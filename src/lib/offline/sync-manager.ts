import { formatOvers, isLegalBall } from "../scoring/engine";
import type { MatchScorecardSnapshot } from "../scoring/service";
import type { OfflineOutboxAdapter, QueuedDeliveryItem } from "./outbox";

export interface SyncConflictInfo {
  conflictingItem: QueuedDeliveryItem;
  authoritativeSequenceNumber: number;
  serverSnapshot: MatchScorecardSnapshot;
  message: string;
}

export interface SyncBatchResult {
  syncedCount: number;
  remainingCount: number;
  latestSnapshot: MatchScorecardSnapshot | null;
  conflict: SyncConflictInfo | null;
  networkError: string | null;
}

export type DeliveryPoster = (item: QueuedDeliveryItem) => Promise<{
  status: number;
  body: {
    snapshot?: MatchScorecardSnapshot;
    authoritativeSequenceNumber?: number;
    error?: string;
    duplicate?: boolean;
  };
}>;

export async function defaultDeliveryPoster(
  item: QueuedDeliveryItem,
): ReturnType<DeliveryPoster> {
  const res = await fetch(`/api/matches/${item.matchId}/deliveries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(item),
  });
  const body = (await res.json()) as Awaited<ReturnType<DeliveryPoster>>["body"];
  return { status: res.status, body };
}

export async function drainOfflineOutbox(params: {
  matchId: string;
  outbox: OfflineOutboxAdapter;
  poster?: DeliveryPoster;
}): Promise<SyncBatchResult> {
  const { matchId, outbox, poster = defaultDeliveryPoster } = params;
  const pending = await outbox.listPendingDeliveries(matchId);

  let syncedCount = 0;
  let latestSnapshot: MatchScorecardSnapshot | null = null;

  for (let i = 0; i < pending.length; i += 1) {
    const item = pending[i]!;
    try {
      const response = await poster(item);
      if (response.status === 201 || response.status === 200) {
        await outbox.removeDelivery(item.idempotencyKey);
        syncedCount += 1;
        if (response.body.snapshot) {
          latestSnapshot = response.body.snapshot;
          await outbox.saveSnapshot(matchId, latestSnapshot);
        }
        continue;
      }

      if (response.status === 409 && response.body.snapshot) {
        await outbox.saveSnapshot(matchId, response.body.snapshot);
        return {
          syncedCount,
          remainingCount: pending.length - i,
          latestSnapshot: response.body.snapshot,
          conflict: {
            conflictingItem: item,
            authoritativeSequenceNumber:
              response.body.authoritativeSequenceNumber ?? 0,
            serverSnapshot: response.body.snapshot,
            message: response.body.error ?? "Sequence conflict detected",
          },
          networkError: null,
        };
      }

      return {
        syncedCount,
        remainingCount: pending.length - i,
        latestSnapshot,
        conflict: null,
        networkError: response.body.error ?? `Server returned ${response.status}`,
      };
    } catch (err) {
      return {
        syncedCount,
        remainingCount: pending.length - i,
        latestSnapshot,
        conflict: null,
        networkError: err instanceof Error ? err.message : "Offline or network unreachable",
      };
    }
  }

  return {
    syncedCount,
    remainingCount: 0,
    latestSnapshot,
    conflict: null,
    networkError: null,
  };
}

export async function rebaseOutboxFromSequence(params: {
  matchId: string;
  outbox: OfflineOutboxAdapter;
  inningsId: string;
  authoritativeSequenceNumber: number;
  discardFirst?: boolean;
}): Promise<QueuedDeliveryItem[]> {
  const current = await params.outbox.listPendingDeliveries(params.matchId);
  const filtered = params.discardFirst ? current.slice(1) : current;

  let nextSeq = params.authoritativeSequenceNumber + 1;
  const rebased = filtered.map((item) => {
    if (item.inningsId !== params.inningsId) return item;
    const updated: QueuedDeliveryItem = {
      ...item,
      expectedSequenceNumber: nextSeq,
    };
    nextSeq += 1;
    return updated;
  });

  await params.outbox.replaceDeliveriesForMatch(params.matchId, rebased);
  return rebased;
}

/**
 * Incrementally applies unsynced IndexedDB deliveries onto the authoritative server snapshot
 * so offline scores update instantaneously without truncating earlier overs.
 */
export function applyPendingDeliveriesOptimistically(
  baseSnapshot: MatchScorecardSnapshot,
  pending: readonly QueuedDeliveryItem[],
): MatchScorecardSnapshot {
  if (pending.length === 0) return baseSnapshot;

  const rules = baseSnapshot.rules;

  const updatedInnings = baseSnapshot.innings.map((inn) => {
    const queuedForInn = pending
      .filter((p) => p.inningsId === inn.id)
      .sort((a, b) => a.expectedSequenceNumber - b.expectedSequenceNumber);

    if (queuedForInn.length === 0) return inn;

    let totalRuns = inn.totalRuns;
    let totalWickets = inn.totalWickets;
    let legalBalls = inn.legalBalls;
    let extrasTotal = inn.extrasTotal;
    let widesTotal = inn.widesTotal;
    let noballsTotal = inn.noballsTotal;
    let byesTotal = inn.byesTotal;
    let legbyesTotal = inn.legbyesTotal;
    let penaltiesTotal = inn.penaltiesTotal;
    let isFreeHitNext = inn.isFreeHitNext;
    let lastSequenceNumber = inn.lastSequenceNumber;
    let strikerId = inn.strikerId;
    let nonStrikerId = inn.nonStrikerId;
    let currentBowlerId = inn.currentBowlerId;
    let previousBowlerId = inn.previousBowlerId;

    const battingCards = inn.battingScorecards.map((b) => ({ ...b }));
    const bowlingCards = inn.bowlingScorecards.map((b) => ({ ...b }));

    const getOrAddBatter = (playerId: string) => {
      let card = battingCards.find((c) => c.playerId === playerId);
      if (!card) {
        card = {
          inningsId: inn.id,
          playerId,
          battingPosition: battingCards.length + 1,
          runs: 0,
          ballsFaced: 0,
          fours: 0,
          sixes: 0,
          dots: 0,
          isOut: false,
          dismissalText: "not out",
          bowlerId: null,
          fielderId: null,
        };
        battingCards.push(card);
      }
      return card;
    };

    const getOrAddBowler = (playerId: string) => {
      let card = bowlingCards.find((c) => c.playerId === playerId);
      if (!card) {
        card = {
          inningsId: inn.id,
          playerId,
          bowlingOrder: bowlingCards.length + 1,
          legalBalls: 0,
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          wides: 0,
          noballs: 0,
          dots: 0,
          foursConceded: 0,
          sixesConceded: 0,
        };
        bowlingCards.push(card);
      }
      return card;
    };

    for (const q of queuedForInn) {
      const legal = isLegalBall(q.extraType);
      const totalBallRuns = q.runsBatter + q.runsExtras;

      totalRuns += totalBallRuns;
      extrasTotal += q.runsExtras;
      if (q.extraType === "wide") widesTotal += q.runsExtras;
      if (q.extraType === "noball") noballsTotal += q.runsExtras;
      if (q.extraType === "bye") byesTotal += q.runsExtras;
      if (q.extraType === "legbye") legbyesTotal += q.runsExtras;
      if (q.extraType === "penalty") penaltiesTotal += q.runsExtras;

      const batter = getOrAddBatter(q.strikerId);
      getOrAddBatter(q.nonStrikerId);
      const bowler = getOrAddBowler(q.bowlerId);

      if (q.extraType !== "wide" && q.extraType !== "penalty") {
        batter.ballsFaced += 1;
      }
      batter.runs += q.runsBatter;
      if (q.runsBatter === 4 && q.extraType !== "bye" && q.extraType !== "legbye") {
        batter.fours += 1;
        bowler.foursConceded += 1;
      }
      if (q.runsBatter === 6 && q.extraType !== "bye" && q.extraType !== "legbye") {
        batter.sixes += 1;
        bowler.sixesConceded += 1;
      }

      if (q.extraType === "wide") {
        bowler.wides += 1;
        bowler.runsConceded += q.runsExtras;
      } else if (q.extraType === "noball") {
        bowler.noballs += 1;
        bowler.runsConceded += q.runsBatter + rules.noballRuns;
      } else if (q.extraType === "none") {
        bowler.runsConceded += q.runsBatter;
      }

      if (legal) {
        legalBalls += 1;
        bowler.legalBalls += 1;
      }

      let nextStriker = q.strikerId;
      let nextNonStriker = q.nonStrikerId;
      let crossings = 0;
      if (q.extraType === "none") crossings = q.runsBatter;
      else if (q.extraType === "wide") crossings = Math.max(0, q.runsExtras - rules.wideRuns);
      else if (q.extraType === "noball")
        crossings = q.runsBatter + Math.max(0, q.runsExtras - rules.noballRuns);
      else if (q.extraType === "bye" || q.extraType === "legbye") crossings = q.runsExtras;

      if (crossings % 2 === 1) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }

      if (q.isWicket && q.wicketType !== "retired_hurt") {
        totalWickets += 1;
        const dismissed = getOrAddBatter(q.dismissedPlayerId ?? q.strikerId);
        dismissed.isOut = true;
        dismissed.dismissalText = q.wicketType.replace(/_/g, " ");
        if (q.nextBatterId) {
          getOrAddBatter(q.nextBatterId);
          if ((q.dismissedPlayerId ?? q.strikerId) === nextStriker) {
            nextStriker = q.nextBatterId;
          } else {
            nextNonStriker = q.nextBatterId;
          }
        }
      }

      if (legal && legalBalls % rules.ballsPerOver === 0) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
        previousBowlerId = q.bowlerId;
        currentBowlerId = null;
      } else {
        currentBowlerId = q.bowlerId;
      }

      if (q.extraType === "noball" && rules.freeHitOnNoball) {
        isFreeHitNext = true;
      } else if (q.extraType !== "wide" && q.extraType !== "penalty") {
        isFreeHitNext = false;
      }

      strikerId = nextStriker;
      nonStrikerId = nextNonStriker;
      lastSequenceNumber = q.expectedSequenceNumber;
    }

    return {
      ...inn,
      totalRuns,
      totalWickets,
      legalBalls,
      oversDisplay: formatOvers(legalBalls, rules.ballsPerOver),
      extrasTotal,
      widesTotal,
      noballsTotal,
      byesTotal,
      legbyesTotal,
      penaltiesTotal,
      isFreeHitNext,
      lastSequenceNumber,
      strikerId,
      nonStrikerId,
      currentBowlerId,
      previousBowlerId,
      battingScorecards: battingCards,
      bowlingScorecards: bowlingCards,
    };
  });

  return {
    ...baseSnapshot,
    innings: updatedInnings,
  };
}
