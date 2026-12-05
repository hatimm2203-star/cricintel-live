import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { auditLogs, innings, matches, tournamentRules } from "../db/schema";
import { AuthGuardError } from "../rbac/server";
import {
  buildMatchScorecardSnapshot,
  recomputeTournamentStandingsInTx,
  type MatchScorecardSnapshot,
} from "./service";

export async function recordTossTransaction(params: {
  matchId: string;
  actorUserId: string;
  tossWinnerTeamId: string;
  tossDecision: "bat" | "bowl";
  ipAddress?: string | null;
}): Promise<MatchScorecardSnapshot> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [matchRow] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, params.matchId))
      .limit(1);

    if (!matchRow) throw new AuthGuardError(404, "Match not found");

    if (
      params.tossWinnerTeamId !== matchRow.homeTeamId &&
      params.tossWinnerTeamId !== matchRow.awayTeamId
    ) {
      throw new AuthGuardError(400, "Toss winner must be one of the participating teams");
    }

    await tx
      .update(matches)
      .set({
        tossWinnerTeamId: params.tossWinnerTeamId,
        tossDecision: params.tossDecision,
        status: matchRow.status === "scheduled" ? "toss" : matchRow.status,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, params.matchId));

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      action: "match.toss_recorded",
      resourceType: "match",
      resourceId: params.matchId,
      metadataJson: {
        tossWinnerTeamId: params.tossWinnerTeamId,
        tossDecision: params.tossDecision,
      },
      ipAddress: params.ipAddress ?? null,
    });

    return buildMatchScorecardSnapshot(tx, params.matchId);
  });
}

export async function startInningsTransaction(params: {
  matchId: string;
  actorUserId: string;
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  maxOvers?: number;
  isSuperOver?: boolean;
  ipAddress?: string | null;
}): Promise<MatchScorecardSnapshot> {
  if (params.strikerId === params.nonStrikerId) {
    throw new AuthGuardError(400, "Opening batters must be two different players");
  }
  if (params.battingTeamId === params.bowlingTeamId) {
    throw new AuthGuardError(400, "Batting and bowling teams must be different");
  }

  const db = getDb();
  return db.transaction(async (tx) => {
    const [matchRow] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, params.matchId))
      .limit(1);

    if (!matchRow) throw new AuthGuardError(404, "Match not found");

    const validPair =
      (params.battingTeamId === matchRow.homeTeamId &&
        params.bowlingTeamId === matchRow.awayTeamId) ||
      (params.battingTeamId === matchRow.awayTeamId &&
        params.bowlingTeamId === matchRow.homeTeamId);

    if (!validPair) {
      throw new AuthGuardError(400, "Selected teams do not match this fixture");
    }

    const [rulesRow] = await tx
      .select()
      .from(tournamentRules)
      .where(eq(tournamentRules.tournamentId, matchRow.tournamentId))
      .limit(1);

    let targetRuns: number | null = null;
    if (params.inningsNumber === 2) {
      const [firstInn] = await tx
        .select()
        .from(innings)
        .where(and(eq(innings.matchId, params.matchId), eq(innings.inningsNumber, 1)))
        .limit(1);
      if (!firstInn) {
        throw new AuthGuardError(400, "First innings must exist before starting second innings");
      }
      targetRuns = firstInn.totalRuns + 1;
    }

    const maxOvers =
      params.maxOvers ??
      (params.isSuperOver ? 1 : (rulesRow?.oversPerInnings ?? 20));

    await tx
      .insert(innings)
      .values({
        matchId: params.matchId,
        inningsNumber: params.inningsNumber,
        battingTeamId: params.battingTeamId,
        bowlingTeamId: params.bowlingTeamId,
        status: "in_progress",
        maxOvers,
        targetRuns,
        strikerId: params.strikerId,
        nonStrikerId: params.nonStrikerId,
        currentBowlerId: params.bowlerId,
        isSuperOver: Boolean(params.isSuperOver),
        startedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [innings.matchId, innings.inningsNumber],
        set: {
          status: "in_progress",
          strikerId: params.strikerId,
          nonStrikerId: params.nonStrikerId,
          currentBowlerId: params.bowlerId,
          targetRuns,
          updatedAt: new Date(),
        },
      });

    await tx
      .update(matches)
      .set({
        status: "live",
        currentInningsNumber: params.inningsNumber,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, params.matchId));

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      action: "innings.started",
      resourceType: "match",
      resourceId: params.matchId,
      metadataJson: {
        inningsNumber: params.inningsNumber,
        battingTeamId: params.battingTeamId,
        targetRuns,
      },
      ipAddress: params.ipAddress ?? null,
    });

    return buildMatchScorecardSnapshot(tx, params.matchId);
  });
}

export async function setCreasePlayersTransaction(params: {
  matchId: string;
  inningsId: string;
  actorUserId: string;
  strikerId?: string | null;
  nonStrikerId?: string | null;
  bowlerId?: string | null;
  swapStrike?: boolean;
}): Promise<MatchScorecardSnapshot> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [inn] = await tx
      .select()
      .from(innings)
      .where(and(eq(innings.id, params.inningsId), eq(innings.matchId, params.matchId)))
      .limit(1);

    if (!inn) throw new AuthGuardError(404, "Innings not found");

    let nextStriker = params.strikerId !== undefined ? params.strikerId : inn.strikerId;
    let nextNonStriker =
      params.nonStrikerId !== undefined ? params.nonStrikerId : inn.nonStrikerId;

    if (params.swapStrike) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }

    if (nextStriker && nextNonStriker && nextStriker === nextNonStriker) {
      throw new AuthGuardError(400, "Striker and non-striker must be different players");
    }

    await tx
      .update(innings)
      .set({
        strikerId: nextStriker,
        nonStrikerId: nextNonStriker,
        currentBowlerId:
          params.bowlerId !== undefined ? params.bowlerId : inn.currentBowlerId,
        updatedAt: new Date(),
      })
      .where(eq(innings.id, inn.id));

    return buildMatchScorecardSnapshot(tx, params.matchId);
  });
}

export async function updateMatchStatusTransaction(params: {
  matchId: string;
  actorUserId: string;
  status: "innings_break" | "rain_delay" | "live" | "abandoned" | "completed";
  winnerTeamId?: string | null;
  resultSummary?: string | null;
  ipAddress?: string | null;
}): Promise<MatchScorecardSnapshot> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [matchRow] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, params.matchId))
      .limit(1);

    if (!matchRow) throw new AuthGuardError(404, "Match not found");

    const isNoResult = params.status === "abandoned";
    await tx
      .update(matches)
      .set({
        status: params.status,
        ...(params.winnerTeamId !== undefined ? { winnerTeamId: params.winnerTeamId } : {}),
        ...(params.resultSummary !== undefined ? { resultSummary: params.resultSummary } : {}),
        ...(isNoResult ? { isNoResult: true } : {}),
        ...(params.status === "completed" || isNoResult
          ? { finalizedBy: params.actorUserId, finalizedAt: new Date() }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(matches.id, params.matchId));

    if (params.status === "completed" || isNoResult) {
      await recomputeTournamentStandingsInTx(tx, matchRow.tournamentId);
    }

    await tx.insert(auditLogs).values({
      actorUserId: params.actorUserId,
      action: "match.status_changed",
      resourceType: "match",
      resourceId: params.matchId,
      metadataJson: { status: params.status, resultSummary: params.resultSummary ?? null },
      ipAddress: params.ipAddress ?? null,
    });

    return buildMatchScorecardSnapshot(tx, params.matchId);
  });
}
