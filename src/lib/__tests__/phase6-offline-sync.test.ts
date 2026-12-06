import { describe, expect, it } from "vitest";
import { createMemoryOutbox, type QueuedDeliveryItem } from "../offline/outbox";
import {
  applyPendingDeliveriesOptimistically,
  drainOfflineOutbox,
  rebaseOutboxFromSequence,
} from "../offline/sync-manager";
import type { MatchScorecardSnapshot } from "../scoring/service";

const MATCH_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const INN_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P1 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const P2 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const BW1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

function makeBaseSnapshot(lastSeq = 0, totalRuns = 0, legalBalls = 0): MatchScorecardSnapshot {
  return {
    match: {
      id: MATCH_ID,
      tournamentId: "11111111-1111-4111-8111-111111111111",
      matchNumber: 1,
      stageLabel: "League",
      venue: "Offline Lab",
      status: "live",
      homeTeamId: "22222222-2222-4222-8222-222222222222",
      awayTeamId: "33333333-3333-4333-8333-333333333333",
      tossWinnerTeamId: null,
      tossDecision: null,
      winnerTeamId: null,
      isTie: false,
      isNoResult: false,
      resultSummary: null,
      currentInningsNumber: 1,
      youtubeLiveUrl: null,
      youtubeBroadcastStatus: "scheduled",
    },
    rules: {
      oversPerInnings: 20,
      maxOversPerBowler: 4,
      ballsPerOver: 6,
      wideRuns: 1,
      noballRuns: 1,
      freeHitOnNoball: true,
      winPoints: 2,
      tiePoints: 1,
      nrPoints: 1,
    },
    teams: {},
    players: {},
    innings: [
      {
        id: INN_ID,
        inningsNumber: 1,
        battingTeamId: "22222222-2222-4222-8222-222222222222",
        bowlingTeamId: "33333333-3333-4333-8333-333333333333",
        status: "in_progress",
        maxOvers: 20,
        totalRuns,
        totalWickets: 0,
        legalBalls,
        oversDisplay: "0.0",
        extrasTotal: 0,
        widesTotal: 0,
        noballsTotal: 0,
        byesTotal: 0,
        legbyesTotal: 0,
        penaltiesTotal: 0,
        targetRuns: null,
        strikerId: P1,
        nonStrikerId: P2,
        currentBowlerId: BW1,
        previousBowlerId: null,
        isFreeHitNext: false,
        lastSequenceNumber: lastSeq,
        isSuperOver: false,
        battingScorecards: [],
        bowlingScorecards: [],
        partnerships: [],
        fallOfWickets: [],
        recentDeliveries: [],
      },
    ],
    commentary: [],
  };
}

function makeQueuedBall(seq: number, runsBatter: number): QueuedDeliveryItem {
  return {
    idempotencyKey: `idem-${seq}`,
    matchId: MATCH_ID,
    inningsId: INN_ID,
    expectedSequenceNumber: seq,
    strikerId: P1,
    nonStrikerId: P2,
    bowlerId: BW1,
    runsBatter,
    extraType: "none",
    runsExtras: 0,
    isWicket: false,
    wicketType: "none",
    dismissedPlayerId: null,
    fielderId: null,
    nextBatterId: null,
    clientRecordedAt: new Date().toISOString(),
  };
}

describe("Phase 6 Offline Outbox, FIFO Sync, Conflicts & Recovery", () => {
  it("computes incremental optimistic score from queued offline deliveries without losing prior runs", () => {
    const base = makeBaseSnapshot(10, 50, 10);
    const queued = [makeQueuedBall(11, 4), makeQueuedBall(12, 6)];

    const optimistic = applyPendingDeliveriesOptimistically(base, queued);
    expect(optimistic.innings[0]?.totalRuns).toBe(60);
    expect(optimistic.innings[0]?.legalBalls).toBe(12);
    expect(optimistic.innings[0]?.oversDisplay).toBe("2.0");
    expect(optimistic.innings[0]?.lastSequenceNumber).toBe(12);
  });

  it("drains offline outbox strictly FIFO, survives network interruption, and recovers snapshot", async () => {
    const outbox = createMemoryOutbox();
    await outbox.saveSnapshot(MATCH_ID, makeBaseSnapshot(0, 0, 0));

    // Enqueue 3 balls out of order; listPendingDeliveries must return FIFO 1, 2, 3
    await outbox.enqueueDelivery(makeQueuedBall(3, 6));
    await outbox.enqueueDelivery(makeQueuedBall(1, 1));
    await outbox.enqueueDelivery(makeQueuedBall(2, 4));

    const sentOrder: number[] = [];
    // Simulate connection dropping on ball #2
    const firstPass = await drainOfflineOutbox({
      matchId: MATCH_ID,
      outbox,
      poster: async (item) => {
        sentOrder.push(item.expectedSequenceNumber);
        if (item.expectedSequenceNumber === 2) {
          throw new Error("Simulated 4G drop");
        }
        return {
          status: 201,
          body: { snapshot: makeBaseSnapshot(1, 1, 1) },
        };
      },
    });

    expect(sentOrder).toEqual([1, 2]);
    expect(firstPass.syncedCount).toBe(1);
    expect(firstPass.remainingCount).toBe(2);
    expect(firstPass.networkError).toContain("Simulated 4G drop");

    // On reconnect, balls #2 and #3 sync in order and snapshot caches cleanly
    const secondPass = await drainOfflineOutbox({
      matchId: MATCH_ID,
      outbox,
      poster: async (item) => ({
        status: 201,
        body: { snapshot: makeBaseSnapshot(item.expectedSequenceNumber, 11, 3) },
      }),
    });

    expect(secondPass.syncedCount).toBe(2);
    expect(secondPass.remainingCount).toBe(0);
    const recovered = await outbox.loadSnapshot(MATCH_ID);
    expect(recovered?.innings[0]?.lastSequenceNumber).toBe(3);
  });

  it("pauses on 409 conflict and cleanly rebases queued sequence numbers", async () => {
    const outbox = createMemoryOutbox();
    await outbox.enqueueDelivery(makeQueuedBall(4, 2));
    await outbox.enqueueDelivery(makeQueuedBall(5, 4));

    const res = await drainOfflineOutbox({
      matchId: MATCH_ID,
      outbox,
      poster: async () => ({
        status: 409,
        body: {
          error: "Sequence conflict",
          authoritativeSequenceNumber: 4,
          snapshot: makeBaseSnapshot(4, 24, 4),
        },
      }),
    });

    expect(res.conflict?.authoritativeSequenceNumber).toBe(4);
    expect(res.remainingCount).toBe(2);

    // Rebase discarding conflicting head ball -> ball #5 becomes #5 cleanly onto server seq 4
    const rebased = await rebaseOutboxFromSequence({
      matchId: MATCH_ID,
      outbox,
      inningsId: INN_ID,
      authoritativeSequenceNumber: 4,
      discardFirst: true,
    });

    expect(rebased).toHaveLength(1);
    expect(rebased[0]?.expectedSequenceNumber).toBe(5);
    expect(rebased[0]?.runsBatter).toBe(4);
  });
});
