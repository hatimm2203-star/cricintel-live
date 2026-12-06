import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  auditLogs,
  battingScorecards,
  bowlingScorecards,
  commentaryEvents,
  deliveries,
  deliveryCorrections,
  fallOfWickets,
  innings,
  matches,
  partnerships,
  players,
  standings,
  teams,
  tournamentRules,
  tournamentTeams,
} from "../db/schema";
import { AuthGuardError } from "../rbac/server";
import {
  replayInnings,
  validateDeliveryAgainstRules,
  type CricketRulesConfig,
  type DeliveryInput,
  type ExtraType,
  type WicketType,
} from "./engine";
import { computeTournamentStandings } from "./standings";

export class ScoringConflictError extends Error {
  readonly status = 409;
  readonly authoritativeSequenceNumber: number;
  readonly snapshot: MatchScorecardSnapshot;

  constructor(
    message: string,
    authoritativeSequenceNumber: number,
    snapshot: MatchScorecardSnapshot,
  ) {
    super(message);
    this.authoritativeSequenceNumber = authoritativeSequenceNumber;
    this.snapshot = snapshot;
  }
}

export interface MatchScorecardSnapshot {
  match: {
    id: string;
    tournamentId: string;
    matchNumber: number;
    stageLabel: string;
    venue: string;
    status: string;
    homeTeamId: string;
    awayTeamId: string;
    tossWinnerTeamId: string | null;
    tossDecision: string | null;
    winnerTeamId: string | null;
    isTie: boolean;
    isNoResult: boolean;
    resultSummary: string | null;
    currentInningsNumber: number;
    youtubeLiveUrl: string | null;
    youtubeBroadcastStatus: string;
  };
  rules: CricketRulesConfig & {
    winPoints: number;
    tiePoints: number;
    nrPoints: number;
  };
  teams: Record<string, { id: string; name: string; shortCode: string; primaryColor: string }>;
  players: Record<string, { id: string; fullName: string; displayName: string; playingRole: string }>;
  innings: Array<{
    id: string;
    inningsNumber: number;
    battingTeamId: string;
    bowlingTeamId: string;
    status: string;
    maxOvers: number;
    totalRuns: number;
    totalWickets: number;
    legalBalls: number;
    oversDisplay: string;
    extrasTotal: number;
    widesTotal: number;
    noballsTotal: number;
    byesTotal: number;
    legbyesTotal: number;
    penaltiesTotal: number;
    targetRuns: number | null;
    strikerId: string | null;
    nonStrikerId: string | null;
    currentBowlerId: string | null;
    previousBowlerId: string | null;
    isFreeHitNext: boolean;
    lastSequenceNumber: number;
    isSuperOver: boolean;
    battingScorecards: Array<typeof battingScorecards.$inferSelect>;
    bowlingScorecards: Array<typeof bowlingScorecards.$inferSelect>;
    partnerships: Array<typeof partnerships.$inferSelect>;
    fallOfWickets: Array<typeof fallOfWickets.$inferSelect>;
    recentDeliveries: Array<typeof deliveries.$inferSelect>;
  }>;
  commentary: Array<typeof commentaryEvents.$inferSelect>;
}

type DbExecutor = Pick<ReturnType<typeof getDb>, "select" | "insert" | "update" | "delete" | "execute">;

async function loadRulesForTournament(
  tx: DbExecutor,
  tournamentId: string,
): Promise<CricketRulesConfig & { winPoints: number; tiePoints: number; nrPoints: number }> {
  const [rulesRow] = await tx
    .select()
    .from(tournamentRules)
    .where(eq(tournamentRules.tournamentId, tournamentId))
    .limit(1);

  return {
    oversPerInnings: rulesRow?.oversPerInnings ?? 20,
    maxOversPerBowler: rulesRow?.maxOversPerBowler ?? 4,
    ballsPerOver: rulesRow?.ballsPerOver ?? 6,
    wideRuns: rulesRow?.wideRuns ?? 1,
    noballRuns: rulesRow?.noballRuns ?? 1,
    freeHitOnNoball: rulesRow?.freeHitOnNoball ?? true,
    winPoints: rulesRow?.winPoints ?? 2,
    tiePoints: rulesRow?.tiePoints ?? 1,
    nrPoints: rulesRow?.nrPoints ?? 1,
  };
}

export async function buildMatchScorecardSnapshot(
  tx: DbExecutor,
  matchId: string,
): Promise<MatchScorecardSnapshot> {
  const [matchRow] = await tx
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!matchRow) {
    throw new AuthGuardError(404, "Match not found");
  }

  const rules = await loadRulesForTournament(tx, matchRow.tournamentId);

  const [teamRows, inningsRows, commentaryRows] = await Promise.all([
    tx
      .select({
        id: teams.id,
        name: teams.name,
        shortCode: teams.shortCode,
        primaryColor: teams.primaryColor,
      })
      .from(teams)
      .where(inArray(teams.id, [matchRow.homeTeamId, matchRow.awayTeamId])),
    tx
      .select()
      .from(innings)
      .where(eq(innings.matchId, matchId))
      .orderBy(asc(innings.inningsNumber)),
    tx
      .select()
      .from(commentaryEvents)
      .where(eq(commentaryEvents.matchId, matchId))
      .orderBy(desc(commentaryEvents.sequenceNumber))
      .limit(50),
  ]);

  const inningsIds = inningsRows.map((i) => i.id);
  const [battingRows, bowlingRows, partnershipRows, fowRows, deliveryRows] =
    inningsIds.length > 0
      ? await Promise.all([
          tx
            .select()
            .from(battingScorecards)
            .where(inArray(battingScorecards.inningsId, inningsIds))
            .orderBy(asc(battingScorecards.battingPosition)),
          tx
            .select()
            .from(bowlingScorecards)
            .where(inArray(bowlingScorecards.inningsId, inningsIds))
            .orderBy(asc(bowlingScorecards.bowlingOrder)),
          tx
            .select()
            .from(partnerships)
            .where(inArray(partnerships.inningsId, inningsIds))
            .orderBy(asc(partnerships.wicketNumber)),
          tx
            .select()
            .from(fallOfWickets)
            .where(inArray(fallOfWickets.inningsId, inningsIds))
            .orderBy(asc(fallOfWickets.wicketNumber)),
          tx
            .select()
            .from(deliveries)
            .where(
              and(inArray(deliveries.inningsId, inningsIds), eq(deliveries.isDeleted, false)),
            )
            .orderBy(asc(deliveries.sequenceNumber)),
        ])
      : [[], [], [], [], []];

  const referencedPlayerIds = new Set<string>();
  for (const inn of inningsRows) {
    if (inn.strikerId) referencedPlayerIds.add(inn.strikerId);
    if (inn.nonStrikerId) referencedPlayerIds.add(inn.nonStrikerId);
    if (inn.currentBowlerId) referencedPlayerIds.add(inn.currentBowlerId);
  }
  for (const b of battingRows) referencedPlayerIds.add(b.playerId);
  for (const bw of bowlingRows) referencedPlayerIds.add(bw.playerId);

  const playerRows =
    referencedPlayerIds.size > 0
      ? await tx
          .select({
            id: players.id,
            fullName: players.fullName,
            displayName: players.displayName,
            playingRole: players.playingRole,
          })
          .from(players)
          .where(inArray(players.id, Array.from(referencedPlayerIds)))
      : [];

  return {
    match: {
      id: matchRow.id,
      tournamentId: matchRow.tournamentId,
      matchNumber: matchRow.matchNumber,
      stageLabel: matchRow.stageLabel,
      venue: matchRow.venue,
      status: matchRow.status,
      homeTeamId: matchRow.homeTeamId,
      awayTeamId: matchRow.awayTeamId,
      tossWinnerTeamId: matchRow.tossWinnerTeamId,
      tossDecision: matchRow.tossDecision,
      winnerTeamId: matchRow.winnerTeamId,
      isTie: matchRow.isTie,
      isNoResult: matchRow.isNoResult,
      resultSummary: matchRow.resultSummary,
      currentInningsNumber: matchRow.currentInningsNumber,
      youtubeLiveUrl: matchRow.youtubeLiveUrl ?? null,
      youtubeBroadcastStatus: matchRow.youtubeBroadcastStatus ?? "scheduled",
    },
    rules,
    teams: Object.fromEntries(teamRows.map((t) => [t.id, t])),
    players: Object.fromEntries(playerRows.map((p) => [p.id, p])),
    innings: inningsRows.map((inn) => {
      const completedOvers = Math.floor(inn.legalBalls / rules.ballsPerOver);
      const remBalls = inn.legalBalls % rules.ballsPerOver;
      return {
        ...inn,
        oversDisplay: `${completedOvers}.${remBalls}`,
        battingScorecards: battingRows.filter((b) => b.inningsId === inn.id),
        bowlingScorecards: bowlingRows.filter((b) => b.inningsId === inn.id),
        partnerships: partnershipRows.filter((p) => p.inningsId === inn.id),
        fallOfWickets: fowRows.filter((f) => f.inningsId === inn.id),
        recentDeliveries: deliveryRows
          .filter((d) => d.inningsId === inn.id)
          .slice(-24),
      };
    }),
    commentary: commentaryRows,
  };
}

export async function recomputeTournamentStandingsInTx(
  tx: DbExecutor,
  tournamentId: string,
) {
  const rules = await loadRulesForTournament(tx, tournamentId);
  const enrolled = await tx
    .select({ teamId: tournamentTeams.teamId, groupId: tournamentTeams.groupId })
    .from(tournamentTeams)
    .where(eq(tournamentTeams.tournamentId, tournamentId));

  const completedMatchesRows = await tx
    .select()
    .from(matches)
    .where(and(eq(matches.tournamentId, tournamentId), eq(matches.status, "completed")));

  const abandonedMatchesRows = await tx
    .select()
    .from(matches)
    .where(and(eq(matches.tournamentId, tournamentId), eq(matches.status, "abandoned")));

  const finishedMatches = [...completedMatchesRows, ...abandonedMatchesRows];
  const matchIds = finishedMatches.map((m) => m.id);

  const allInningsRows =
    matchIds.length > 0
      ? await tx.select().from(innings).where(inArray(innings.matchId, matchIds))
      : [];

  const computed = computeTournamentStandings({
    teamIds: enrolled.map((e) => e.teamId),
    completedMatches: finishedMatches.map((m) => ({
      homeTeamId: m.homeTeamId,
      awayTeamId: m.awayTeamId,
      winnerTeamId: m.winnerTeamId,
      isTie: m.isTie,
      isNoResult: m.isNoResult || m.status === "abandoned",
      ballsPerOver: rules.ballsPerOver,
      innings: allInningsRows
        .filter((i) => i.matchId === m.id)
        .map((i) => ({
          battingTeamId: i.battingTeamId,
          bowlingTeamId: i.bowlingTeamId,
          totalRuns: i.totalRuns,
          totalWickets: i.totalWickets,
          legalBalls: i.legalBalls,
          maxOvers: i.maxOvers,
          isSuperOver: i.isSuperOver,
        })),
    })),
    winPoints: rules.winPoints,
    tiePoints: rules.tiePoints,
    nrPoints: rules.nrPoints,
    ballsPerOver: rules.ballsPerOver,
  });

  const groupMap = new Map(enrolled.map((e) => [e.teamId, e.groupId]));

  for (const row of computed) {
    await tx
      .insert(standings)
      .values({
        tournamentId,
        groupId: groupMap.get(row.teamId) ?? null,
        teamId: row.teamId,
        played: row.played,
        won: row.won,
        lost: row.lost,
        tied: row.tied,
        noResult: row.noResult,
        points: row.points,
        runsFor: row.runsFor,
        ballsFacedFor: row.ballsFacedFor,
        runsAgainst: row.runsAgainst,
        ballsBowledAgainst: row.ballsBowledAgainst,
        netRunRate: row.netRunRate,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [standings.tournamentId, standings.teamId],
        set: {
          played: row.played,
          won: row.won,
          lost: row.lost,
          tied: row.tied,
          noResult: row.noResult,
          points: row.points,
          runsFor: row.runsFor,
          ballsFacedFor: row.ballsFacedFor,
          runsAgainst: row.runsAgainst,
          ballsBowledAgainst: row.ballsBowledAgainst,
          netRunRate: row.netRunRate,
          updatedAt: new Date(),
        },
      });
  }
}

async function rebuildInningsProjectionsInTx(params: {
  tx: DbExecutor;
  matchRow: typeof matches.$inferSelect;
  inningsRow: typeof innings.$inferSelect;
  rules: CricketRulesConfig;
  initialBatters?: { strikerId: string | null; nonStrikerId: string | null; bowlerId: string | null };
}) {
  const { tx, matchRow, inningsRow, rules, initialBatters } = params;

  const activeDeliveries = await tx
    .select()
    .from(deliveries)
    .where(and(eq(deliveries.inningsId, inningsRow.id), eq(deliveries.isDeleted, false)))
    .orderBy(asc(deliveries.sequenceNumber));

  const inputs: DeliveryInput[] = activeDeliveries.map((d) => ({
    id: d.id,
    sequenceNumber: d.sequenceNumber,
    strikerId: d.strikerId,
    nonStrikerId: d.nonStrikerId,
    bowlerId: d.bowlerId,
    runsBatter: d.runsBatter,
    extraType: d.extraType,
    runsExtras: d.runsExtras,
    isFour: d.isFour,
    isSix: d.isSix,
    isWicket: d.isWicket,
    wicketType: d.wicketType,
    dismissedPlayerId: d.dismissedPlayerId,
    fielderId: d.fielderId,
    shotZone: d.shotZone,
    noBallReason: d.noBallReason,
  }));

  const replayed = replayInnings({
    rules,
    maxOvers: inningsRow.maxOvers,
    targetRuns: inningsRow.targetRuns,
    deliveries: inputs,
    initialStrikerId: initialBatters?.strikerId ?? inningsRow.strikerId,
    initialNonStrikerId: initialBatters?.nonStrikerId ?? inningsRow.nonStrikerId,
    initialBowlerId: initialBatters?.bowlerId ?? inningsRow.currentBowlerId,
  });

  // Update each active delivery's derived over/ball numbers if an edit shifted earlier balls
  for (let i = 0; i < activeDeliveries.length; i += 1) {
    const row = activeDeliveries[i]!;
    const meta = replayed.deliveriesMeta[i]!;
    if (
      row.overNumber !== meta.overNumber ||
      row.ballInOver !== meta.ballInOver ||
      row.legalBallNumber !== meta.legalBallNumber ||
      row.isFreeHit !== meta.isFreeHit ||
      row.totalRunsOnBall !== meta.totalRunsOnBall
    ) {
      await tx
        .update(deliveries)
        .set({
          overNumber: meta.overNumber,
          ballInOver: meta.ballInOver,
          legalBallNumber: meta.legalBallNumber,
          isFreeHit: meta.isFreeHit,
          totalRunsOnBall: meta.totalRunsOnBall,
        })
        .where(eq(deliveries.id, row.id));
    }
  }

  // Atomically replace derived projections for this innings
  await Promise.all([
    tx.delete(battingScorecards).where(eq(battingScorecards.inningsId, inningsRow.id)),
    tx.delete(bowlingScorecards).where(eq(bowlingScorecards.inningsId, inningsRow.id)),
    tx.delete(partnerships).where(eq(partnerships.inningsId, inningsRow.id)),
    tx.delete(fallOfWickets).where(eq(fallOfWickets.inningsId, inningsRow.id)),
  ]);

  const insertOps: Promise<unknown>[] = [];
  if (replayed.battingScorecards.length > 0) {
    insertOps.push(
      tx.insert(battingScorecards).values(
        replayed.battingScorecards.map((b) => ({
          inningsId: inningsRow.id,
          ...b,
        })),
      ),
    );
  }
  if (replayed.bowlingScorecards.length > 0) {
    insertOps.push(
      tx.insert(bowlingScorecards).values(
        replayed.bowlingScorecards.map((b) => ({
          inningsId: inningsRow.id,
          ...b,
        })),
      ),
    );
  }
  if (replayed.partnerships.length > 0) {
    insertOps.push(
      tx.insert(partnerships).values(
        replayed.partnerships.map((p) => ({
          inningsId: inningsRow.id,
          ...p,
        })),
      ),
    );
  }
  if (replayed.fallOfWickets.length > 0) {
    insertOps.push(
      tx.insert(fallOfWickets).values(
        replayed.fallOfWickets.map((f) => ({
          inningsId: inningsRow.id,
          ...f,
        })),
      ),
    );
  }
  if (insertOps.length > 0) {
    await Promise.all(insertOps);
  }

  const nextStatus =
    replayed.status === "completed" ? ("completed" as const) : ("in_progress" as const);

  // Preserve current crease batters/bowler when no deliveries remain after undo
  const finalStrikerId =
    activeDeliveries.length > 0
      ? replayed.strikerId ?? inningsRow.strikerId
      : inningsRow.strikerId;
  const finalNonStrikerId =
    activeDeliveries.length > 0
      ? replayed.nonStrikerId ?? inningsRow.nonStrikerId
      : inningsRow.nonStrikerId;
  const finalBowlerId =
    activeDeliveries.length > 0
      ? replayed.currentBowlerId
      : inningsRow.currentBowlerId;

  await tx
    .update(innings)
    .set({
      status: nextStatus,
      totalRuns: replayed.totalRuns,
      totalWickets: replayed.totalWickets,
      legalBalls: replayed.legalBalls,
      extrasTotal: replayed.extrasTotal,
      widesTotal: replayed.widesTotal,
      noballsTotal: replayed.noballsTotal,
      byesTotal: replayed.byesTotal,
      legbyesTotal: replayed.legbyesTotal,
      penaltiesTotal: replayed.penaltiesTotal,
      isFreeHitNext: replayed.isFreeHitNext,
      lastSequenceNumber: replayed.lastSequenceNumber,
      strikerId: finalStrikerId,
      nonStrikerId: finalNonStrikerId,
      currentBowlerId: finalBowlerId,
      previousBowlerId: replayed.previousBowlerId,
      completedAt: nextStatus === "completed" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(innings.id, inningsRow.id));

  // If 2nd innings finished -> compute official match outcome & tournament standings atomically
  if (inningsRow.inningsNumber === 2) {
    if (nextStatus === "completed") {
      const [firstInnings] = await tx
        .select()
        .from(innings)
        .where(and(eq(innings.matchId, matchRow.id), eq(innings.inningsNumber, 1)))
        .limit(1);

      if (firstInnings) {
        const teamRows = await tx
          .select({ id: teams.id, name: teams.name })
          .from(teams)
          .where(inArray(teams.id, [inningsRow.battingTeamId, inningsRow.bowlingTeamId]));
        const teamName = new Map(teamRows.map((t) => [t.id, t.name]));

        let winnerTeamId: string | null = null;
        let isTie = false;
        let resultSummary = "";

        if (replayed.totalRuns > firstInnings.totalRuns) {
          winnerTeamId = inningsRow.battingTeamId;
          const wicketsLeft = Math.max(1, 10 - replayed.totalWickets);
          resultSummary = `${teamName.get(winnerTeamId) ?? "Chasing team"} won by ${wicketsLeft} wicket(s)`;
        } else if (replayed.totalRuns < firstInnings.totalRuns) {
          winnerTeamId = inningsRow.bowlingTeamId;
          const margin = firstInnings.totalRuns - replayed.totalRuns;
          resultSummary = `${teamName.get(winnerTeamId) ?? "Defending team"} won by ${margin} run(s)`;
        } else {
          isTie = true;
          resultSummary = "Match tied";
        }

        await tx
          .update(matches)
          .set({
            status: "completed",
            winnerTeamId,
            isTie,
            resultSummary,
            updatedAt: new Date(),
          })
          .where(eq(matches.id, matchRow.id));

        await recomputeTournamentStandingsInTx(tx, matchRow.tournamentId);
      }
    } else if (matchRow.status === "completed") {
      // Undoing a winning ball restores match to live and refreshes standings
      await tx
        .update(matches)
        .set({
          status: "live",
          winnerTeamId: null,
          isTie: false,
          resultSummary: null,
          updatedAt: new Date(),
        })
        .where(eq(matches.id, matchRow.id));

      await recomputeTournamentStandingsInTx(tx, matchRow.tournamentId);
    }
  }

  return replayed;
}

export interface RecordDeliveryParams {
  matchId: string;
  inningsId: string;
  actorUserId: string;
  idempotencyKey: string;
  expectedSequenceNumber: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsBatter: number;
  extraType: ExtraType;
  runsExtras: number;
  isWicket: boolean;
  wicketType: WicketType;
  dismissedPlayerId?: string | null;
  fielderId?: string | null;
  nextBatterId?: string | null;
  pitchX?: number | null;
  pitchY?: number | null;
  shotZone?: string | null;
  noBallReason?: string | null;
  clientRecordedAt?: string | null;
  ipAddress?: string | null;
}

export async function recordDeliveryTransaction(params: RecordDeliveryParams): Promise<{
  duplicate: boolean;
  deliveryId: string;
  sequenceNumber: number;
  snapshot: MatchScorecardSnapshot;
}> {
  const db = getDb();

  return db.transaction(async (tx) => {
    // 1. Lock the innings row first to serialize concurrent scoring writes on this innings
    await tx.execute(
      sql`SELECT id FROM innings WHERE id = ${params.inningsId} AND match_id = ${params.matchId} FOR UPDATE`,
    );

    const [inningsRow] = await tx
      .select()
      .from(innings)
      .where(and(eq(innings.id, params.inningsId), eq(innings.matchId, params.matchId)))
      .limit(1);

    if (!inningsRow) {
      throw new AuthGuardError(404, "Innings not found for this match");
    }

    // 2. Idempotency check BEFORE sequence check so dropped-response retries return 200 idempotently
    const [existingDelivery] = await tx
      .select()
      .from(deliveries)
      .where(
        and(
          eq(deliveries.inningsId, params.inningsId),
          eq(deliveries.idempotencyKey, params.idempotencyKey),
        ),
      )
      .limit(1);

    if (existingDelivery) {
      const snapshot = await buildMatchScorecardSnapshot(tx, params.matchId);
      return {
        duplicate: true,
        deliveryId: existingDelivery.id,
        sequenceNumber: existingDelivery.sequenceNumber,
        snapshot,
      };
    }

    // 3. Enforce strict monotonic sequence ordering
    const expectedSeq = inningsRow.lastSequenceNumber + 1;
    if (params.expectedSequenceNumber !== expectedSeq) {
      const snapshot = await buildMatchScorecardSnapshot(tx, params.matchId);
      throw new ScoringConflictError(
        `Sequence conflict: expected ${expectedSeq}, received ${params.expectedSequenceNumber}`,
        inningsRow.lastSequenceNumber,
        snapshot,
      );
    }

    if (inningsRow.status !== "in_progress") {
      throw new AuthGuardError(400, `Cannot score when innings status is ${inningsRow.status}`);
    }

    const [matchRow] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, params.matchId))
      .limit(1);

    if (!matchRow) {
      throw new AuthGuardError(404, "Match not found");
    }

    const rules = await loadRulesForTournament(tx, matchRow.tournamentId);

    const [bowlerCard] = await tx
      .select({ legalBalls: bowlingScorecards.legalBalls })
      .from(bowlingScorecards)
      .where(
        and(
          eq(bowlingScorecards.inningsId, inningsRow.id),
          eq(bowlingScorecards.playerId, params.bowlerId),
        ),
      )
      .limit(1);

    const deliveryInput: DeliveryInput = {
      sequenceNumber: expectedSeq,
      strikerId: params.strikerId,
      nonStrikerId: params.nonStrikerId,
      bowlerId: params.bowlerId,
      runsBatter: params.runsBatter,
      extraType: params.extraType,
      runsExtras: params.runsExtras,
      isWicket: params.isWicket,
      wicketType: params.wicketType,
      dismissedPlayerId: params.dismissedPlayerId ?? null,
      fielderId: params.fielderId ?? null,
      nextBatterId: params.nextBatterId ?? null,
      pitchX: params.pitchX ?? null,
      pitchY: params.pitchY ?? null,
      shotZone: params.shotZone ?? null,
      noBallReason: params.noBallReason ?? null,
    };

    const validationError = validateDeliveryAgainstRules({
      input: deliveryInput,
      rules,
      isFreeHitActive: inningsRow.isFreeHitNext,
      currentBowlerLegalBalls: bowlerCard?.legalBalls ?? 0,
      maxOvers: inningsRow.maxOvers,
      currentLegalBalls: inningsRow.legalBalls,
      currentWickets: inningsRow.totalWickets,
    });

    if (validationError) {
      throw new AuthGuardError(400, validationError);
    }

    const isLegal =
      params.extraType !== "wide" &&
      params.extraType !== "noball" &&
      params.extraType !== "penalty";

    const [inserted] = await tx
      .insert(deliveries)
      .values({
        matchId: params.matchId,
        inningsId: params.inningsId,
        sequenceNumber: expectedSeq,
        overNumber: Math.floor(inningsRow.legalBalls / rules.ballsPerOver) + 1,
        ballInOver: (inningsRow.legalBalls % rules.ballsPerOver) + 1,
        legalBallNumber: isLegal ? inningsRow.legalBalls + 1 : null,
        strikerId: params.strikerId,
        nonStrikerId: params.nonStrikerId,
        bowlerId: params.bowlerId,
        runsBatter: params.runsBatter,
        extraType: params.extraType,
        runsExtras: params.runsExtras,
        totalRunsOnBall: params.runsBatter + params.runsExtras,
        isLegalDelivery: isLegal,
        isFreeHit: inningsRow.isFreeHitNext,
        isFour:
          params.runsBatter === 4 &&
          params.extraType !== "bye" &&
          params.extraType !== "legbye",
        isSix:
          params.runsBatter === 6 &&
          params.extraType !== "bye" &&
          params.extraType !== "legbye",
        isWicket: params.isWicket,
        wicketType: params.wicketType,
        dismissedPlayerId: params.isWicket
          ? (params.dismissedPlayerId ?? params.strikerId)
          : null,
        fielderId: params.fielderId ?? null,
        pitchX: params.pitchX !== undefined && params.pitchX !== null ? String(params.pitchX) : null,
        pitchY: params.pitchY !== undefined && params.pitchY !== null ? String(params.pitchY) : null,
        shotZone: params.shotZone ?? null,
        noBallReason: params.noBallReason ?? null,
        idempotencyKey: params.idempotencyKey,
        clientRecordedAt: params.clientRecordedAt ? new Date(params.clientRecordedAt) : null,
        recordedBy: params.actorUserId,
      })
      .returning();

    const replayed = await rebuildInningsProjectionsInTx({
      tx,
      matchRow,
      inningsRow,
      rules,
    });

    // If nextBatterId was supplied on a wicket, apply incoming batter onto innings crease
    if (params.isWicket && params.nextBatterId && replayed.totalWickets < 10) {
      const [latestInn] = await tx
        .select()
        .from(innings)
        .where(eq(innings.id, inningsRow.id))
        .limit(1);

      if (latestInn && (!latestInn.strikerId || !latestInn.nonStrikerId)) {
        await tx
          .update(innings)
          .set({
            strikerId: latestInn.strikerId ?? params.nextBatterId,
            nonStrikerId: latestInn.strikerId ? (latestInn.nonStrikerId ?? params.nextBatterId) : latestInn.nonStrikerId,
          })
          .where(eq(innings.id, inningsRow.id));
      }
    }

    const latestMeta = replayed.deliveriesMeta[replayed.deliveriesMeta.length - 1]!;
    const [commentaryInsert, auditInsert] = [
      tx.insert(commentaryEvents).values({
        matchId: params.matchId,
        inningsId: params.inningsId,
        deliveryId: inserted.id,
        sequenceNumber: expectedSeq,
        overLabel: latestMeta.overLabel,
        text: latestMeta.commentaryText,
        isHighlight: latestMeta.isHighlight,
        authorType: "engine",
        createdBy: params.actorUserId,
      }),
      tx.insert(auditLogs).values({
        actorUserId: params.actorUserId,
        action: "scoring.delivery_recorded",
        resourceType: "delivery",
        resourceId: inserted.id,
        metadataJson: {
          matchId: params.matchId,
          inningsId: params.inningsId,
          sequenceNumber: expectedSeq,
          runsTotal: inserted.totalRunsOnBall,
          extraType: inserted.extraType,
          isWicket: inserted.isWicket,
        },
        ipAddress: params.ipAddress ?? null,
      }),
    ];
    await Promise.all([commentaryInsert, auditInsert]);

    const snapshot = await buildMatchScorecardSnapshot(tx, params.matchId);
    return {
      duplicate: false,
      deliveryId: inserted.id,
      sequenceNumber: expectedSeq,
      snapshot,
    };
  });
}

export async function correctOrUndoDeliveryTransaction(params: {
  matchId: string;
  inningsId: string;
  actorUserId: string;
  actionType: "undo_latest" | "edit_delivery";
  targetDeliveryId?: string;
  reason: string;
  patch?: {
    runsBatter?: number;
    extraType?: ExtraType;
    runsExtras?: number;
    isWicket?: boolean;
    wicketType?: WicketType;
    dismissedPlayerId?: string | null;
    fielderId?: string | null;
  };
  ipAddress?: string | null;
}): Promise<{ snapshot: MatchScorecardSnapshot }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM innings WHERE id = ${params.inningsId} AND match_id = ${params.matchId} FOR UPDATE`,
    );

    const [inningsRow] = await tx
      .select()
      .from(innings)
      .where(and(eq(innings.id, params.inningsId), eq(innings.matchId, params.matchId)))
      .limit(1);

    if (!inningsRow) {
      throw new AuthGuardError(404, "Innings not found");
    }

    const [matchRow] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, params.matchId))
      .limit(1);

    if (!matchRow) {
      throw new AuthGuardError(404, "Match not found");
    }

    const rules = await loadRulesForTournament(tx, matchRow.tournamentId);

    const targetRow =
      params.actionType === "undo_latest"
        ? (
            await tx
              .select()
              .from(deliveries)
              .where(
                and(
                  eq(deliveries.inningsId, params.inningsId),
                  eq(deliveries.isDeleted, false),
                ),
              )
              .orderBy(desc(deliveries.sequenceNumber))
              .limit(1)
          )[0]
        : params.targetDeliveryId
          ? (
              await tx
                .select()
                .from(deliveries)
                .where(
                  and(
                    eq(deliveries.id, params.targetDeliveryId),
                    eq(deliveries.inningsId, params.inningsId),
                    eq(deliveries.isDeleted, false),
                  ),
                )
                .limit(1)
            )[0]
          : undefined;

    if (!targetRow) {
      throw new AuthGuardError(404, "No active delivery available to correct or undo");
    }

    const beforeSnapshot = { ...targetRow };
    let afterSnapshot: Record<string, unknown>;

    if (params.actionType === "undo_latest") {
      const [softDeleted] = await tx
        .update(deliveries)
        .set({ isDeleted: true })
        .where(eq(deliveries.id, targetRow.id))
        .returning();

      await tx
        .delete(commentaryEvents)
        .where(eq(commentaryEvents.deliveryId, targetRow.id));

      afterSnapshot = { ...softDeleted };

      await tx.insert(deliveryCorrections).values({
        matchId: params.matchId,
        inningsId: params.inningsId,
        targetDeliveryId: targetRow.id,
        actionType: "undo_soft_delete",
        beforeSnapshotJson: beforeSnapshot,
        afterSnapshotJson: afterSnapshot,
        reason: params.reason.trim(),
        correctedBy: params.actorUserId,
      });
    } else {
      const nextRunsBatter = params.patch?.runsBatter ?? targetRow.runsBatter;
      const nextExtraType = params.patch?.extraType ?? targetRow.extraType;
      const nextRunsExtras = params.patch?.runsExtras ?? targetRow.runsExtras;
      const nextIsWicket = params.patch?.isWicket ?? targetRow.isWicket;
      const nextWicketType = params.patch?.wicketType ?? targetRow.wicketType;
      const nextIsLegal =
        nextExtraType !== "wide" &&
        nextExtraType !== "noball" &&
        nextExtraType !== "penalty";

      const validationError = validateDeliveryAgainstRules({
        input: {
          sequenceNumber: targetRow.sequenceNumber,
          strikerId: targetRow.strikerId,
          nonStrikerId: targetRow.nonStrikerId,
          bowlerId: targetRow.bowlerId,
          runsBatter: nextRunsBatter,
          extraType: nextExtraType,
          runsExtras: nextRunsExtras,
          isWicket: nextIsWicket,
          wicketType: nextIsWicket ? nextWicketType : "none",
        },
        rules,
        isFreeHitActive: targetRow.isFreeHit,
        currentBowlerLegalBalls: 0,
        maxOvers: inningsRow.maxOvers,
        currentLegalBalls: 0,
        currentWickets: 0,
      });

      if (validationError) {
        throw new AuthGuardError(400, validationError);
      }

      const [updated] = await tx
        .update(deliveries)
        .set({
          runsBatter: nextRunsBatter,
          extraType: nextExtraType,
          runsExtras: nextRunsExtras,
          totalRunsOnBall: nextRunsBatter + nextRunsExtras,
          isLegalDelivery: nextIsLegal,
          isFour:
            nextRunsBatter === 4 &&
            nextExtraType !== "bye" &&
            nextExtraType !== "legbye",
          isSix:
            nextRunsBatter === 6 &&
            nextExtraType !== "bye" &&
            nextExtraType !== "legbye",
          isWicket: nextIsWicket,
          wicketType: nextIsWicket ? nextWicketType : "none",
          dismissedPlayerId: nextIsWicket
            ? (params.patch?.dismissedPlayerId ?? targetRow.strikerId)
            : null,
          fielderId: nextIsWicket ? (params.patch?.fielderId ?? null) : null,
        })
        .where(eq(deliveries.id, targetRow.id))
        .returning();

      afterSnapshot = { ...updated };

      await tx.insert(deliveryCorrections).values({
        matchId: params.matchId,
        inningsId: params.inningsId,
        targetDeliveryId: targetRow.id,
        actionType: "edit_delivery",
        beforeSnapshotJson: beforeSnapshot,
        afterSnapshotJson: afterSnapshot,
        reason: params.reason.trim(),
        correctedBy: params.actorUserId,
      });
    }

    const replayed = await rebuildInningsProjectionsInTx({
      tx,
      matchRow,
      inningsRow,
      rules,
    });

    if (params.actionType === "edit_delivery") {
      const updatedMeta = replayed.deliveriesMeta.find(
        (m) => m.sequenceNumber === targetRow.sequenceNumber,
      );
      if (updatedMeta) {
        await tx
          .update(commentaryEvents)
          .set({
            text: `[Corrected] ${updatedMeta.commentaryText}`,
            isHighlight: updatedMeta.isHighlight,
          })
          .where(eq(commentaryEvents.deliveryId, targetRow.id));
      }
    }

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      action:
        params.actionType === "undo_latest"
          ? "scoring.delivery_undone"
          : "scoring.delivery_edited",
      resourceType: "delivery",
      resourceId: targetRow.id,
      metadataJson: {
        matchId: params.matchId,
        inningsId: params.inningsId,
        sequenceNumber: targetRow.sequenceNumber,
        reason: params.reason.trim(),
      },
      ipAddress: params.ipAddress ?? null,
    });

    const snapshot = await buildMatchScorecardSnapshot(tx, params.matchId);
    return { snapshot };
  });
}
