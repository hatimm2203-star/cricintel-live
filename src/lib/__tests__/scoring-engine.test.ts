import { describe, expect, it } from "vitest";
import {
  replayInnings,
  validateDeliveryAgainstRules,
  type CricketRulesConfig,
  type DeliveryInput,
} from "../scoring/engine";
import { computeTournamentStandings } from "../scoring/standings";

const T20_RULES: CricketRulesConfig = {
  oversPerInnings: 20,
  maxOversPerBowler: 4,
  ballsPerOver: 6,
  wideRuns: 1,
  noballRuns: 1,
  freeHitOnNoball: true,
};

const B1 = "00000000-0000-4000-8000-000000000001";
const B2 = "00000000-0000-4000-8000-000000000002";
const B3 = "00000000-0000-4000-8000-000000000003";
const BW1 = "00000000-0000-4000-8000-000000000011";
const BW2 = "00000000-0000-4000-8000-000000000012";

describe("Phase 5 Deterministic Cricket Scoring Engine", () => {
  it("tracks strike rotation, wides, no-balls, free hits, maidens, and wickets accurately", () => {
    const deliveries: DeliveryInput[] = [
      // Ball 1: B1 hits 1 -> B2 on strike
      {
        sequenceNumber: 1,
        strikerId: B1,
        nonStrikerId: B2,
        bowlerId: BW1,
        runsBatter: 1,
        extraType: "none",
        runsExtras: 0,
        isWicket: false,
        wicketType: "none",
      },
      // Ball 2: Wide (1 extra) -> B2 stays on strike, 1 legal ball still
      {
        sequenceNumber: 2,
        strikerId: B2,
        nonStrikerId: B1,
        bowlerId: BW1,
        runsBatter: 0,
        extraType: "wide",
        runsExtras: 1,
        isWicket: false,
        wicketType: "none",
      },
      // Ball 3: No-ball + 4 off bat -> 5 runs, B2 stays on strike, free hit next
      {
        sequenceNumber: 3,
        strikerId: B2,
        nonStrikerId: B1,
        bowlerId: BW1,
        runsBatter: 4,
        extraType: "noball",
        runsExtras: 1,
        isWicket: false,
        wicketType: "none",
      },
      // Ball 4: Legal ball, B2 dots on free hit
      {
        sequenceNumber: 4,
        strikerId: B2,
        nonStrikerId: B1,
        bowlerId: BW1,
        runsBatter: 0,
        extraType: "none",
        runsExtras: 0,
        isWicket: false,
        wicketType: "none",
      },
      // Ball 5: B2 hits 6
      {
        sequenceNumber: 5,
        strikerId: B2,
        nonStrikerId: B1,
        bowlerId: BW1,
        runsBatter: 6,
        extraType: "none",
        runsExtras: 0,
        isWicket: false,
        wicketType: "none",
      },
      // Ball 6: B2 bowled! B3 comes in as nextBatterId
      {
        sequenceNumber: 6,
        strikerId: B2,
        nonStrikerId: B1,
        bowlerId: BW1,
        runsBatter: 0,
        extraType: "none",
        runsExtras: 0,
        isWicket: true,
        wicketType: "bowled",
        dismissedPlayerId: B2,
        nextBatterId: B3,
      },
      // Ball 7: B3 dots -> legal ball 5
      {
        sequenceNumber: 7,
        strikerId: B3,
        nonStrikerId: B1,
        bowlerId: BW1,
        runsBatter: 0,
        extraType: "none",
        runsExtras: 0,
        isWicket: false,
        wicketType: "none",
      },
      // Ball 8: B3 dots -> over completes (6 legal balls), strike swaps to B1!
      {
        sequenceNumber: 8,
        strikerId: B3,
        nonStrikerId: B1,
        bowlerId: BW1,
        runsBatter: 0,
        extraType: "none",
        runsExtras: 0,
        isWicket: false,
        wicketType: "none",
      },
    ];

    const state = replayInnings({
      rules: T20_RULES,
      maxOvers: 20,
      targetRuns: null,
      deliveries,
    });

    expect(state.totalRuns).toBe(13); // 1 + 1wd + (4+1nb) + 6
    expect(state.totalWickets).toBe(1);
    expect(state.legalBalls).toBe(6);
    expect(state.oversDisplay).toBe("1.0");
    expect(state.extrasTotal).toBe(2);
    expect(state.widesTotal).toBe(1);
    expect(state.noballsTotal).toBe(1);
    expect(state.strikerId).toBe(B1); // Over-end swap!
    expect(state.nonStrikerId).toBe(B3);
    expect(state.previousBowlerId).toBe(BW1);
    expect(state.currentBowlerId).toBeNull();

    const b2Card = state.battingScorecards.find((b) => b.playerId === B2)!;
    expect(b2Card.runs).toBe(10);
    expect(b2Card.ballsFaced).toBe(4); // Wide excluded, no-ball included!
    expect(b2Card.fours).toBe(1);
    expect(b2Card.sixes).toBe(1);
    expect(b2Card.isOut).toBe(true);

    const bw1Card = state.bowlingScorecards.find((b) => b.playerId === BW1)!;
    expect(bw1Card.legalBalls).toBe(6);
    expect(bw1Card.runsConceded).toBe(13);
    expect(bw1Card.wickets).toBe(1);
    expect(bw1Card.maidens).toBe(0);

    expect(state.fallOfWickets).toHaveLength(1);
    expect(state.fallOfWickets[0]?.scoreAtFall).toBe(13);
  });

  it("awards a maiden over when only byes/legbyes occur and blocks bowled on free hit", () => {
    const freeHitErr = validateDeliveryAgainstRules({
      input: {
        sequenceNumber: 2,
        strikerId: B1,
        nonStrikerId: B2,
        bowlerId: BW2,
        runsBatter: 0,
        extraType: "none",
        runsExtras: 0,
        isWicket: true,
        wicketType: "bowled",
      },
      rules: T20_RULES,
      isFreeHitActive: true,
      currentBowlerLegalBalls: 0,
      maxOvers: 20,
      currentLegalBalls: 0,
      currentWickets: 0,
    });
    expect(freeHitErr).toContain("free hit");

    // Run out IS allowed on a free hit
    const runOutOk = validateDeliveryAgainstRules({
      input: {
        sequenceNumber: 2,
        strikerId: B1,
        nonStrikerId: B2,
        bowlerId: BW2,
        runsBatter: 0,
        extraType: "none",
        runsExtras: 0,
        isWicket: true,
        wicketType: "run_out",
      },
      rules: T20_RULES,
      isFreeHitActive: true,
      currentBowlerLegalBalls: 0,
      maxOvers: 20,
      currentLegalBalls: 0,
      currentWickets: 0,
    });
    expect(runOutOk).toBeNull();

    // 5 dots + 1 bye -> still a maiden over for BW2!
    const maidenBalls: DeliveryInput[] = Array.from({ length: 6 }, (_, idx) => ({
      sequenceNumber: idx + 1,
      strikerId: B1,
      nonStrikerId: B2,
      bowlerId: BW2,
      runsBatter: 0,
      extraType: idx === 5 ? ("bye" as const) : ("none" as const),
      runsExtras: idx === 5 ? 1 : 0,
      isWicket: false,
      wicketType: "none",
    }));

    const state = replayInnings({
      rules: T20_RULES,
      maxOvers: 20,
      targetRuns: null,
      deliveries: maidenBalls,
    });
    expect(state.totalRuns).toBe(1);
    expect(state.bowlingScorecards[0]?.maidens).toBe(1);
    expect(state.bowlingScorecards[0]?.runsConceded).toBe(0);
  });

  it("applies ICC all-out quota rule in tournament Net Run Rate", () => {
    const table = computeTournamentStandings({
      teamIds: ["team-a", "team-b"],
      completedMatches: [
        {
          homeTeamId: "team-a",
          awayTeamId: "team-b",
          winnerTeamId: "team-b",
          isTie: false,
          isNoResult: false,
          ballsPerOver: 6,
          innings: [
            // Team A all out for 100 in just 10 overs -> NRR counts full 20 overs (5.00 RPO)
            {
              battingTeamId: "team-a",
              bowlingTeamId: "team-b",
              totalRuns: 100,
              totalWickets: 10,
              legalBalls: 60,
              maxOvers: 20,
              isSuperOver: false,
            },
            // Team B chases 101 in 10 overs (10.10 RPO)
            {
              battingTeamId: "team-b",
              bowlingTeamId: "team-a",
              totalRuns: 101,
              totalWickets: 2,
              legalBalls: 60,
              maxOvers: 20,
              isSuperOver: false,
            },
          ],
        },
      ],
      winPoints: 2,
      tiePoints: 1,
      nrPoints: 1,
      ballsPerOver: 6,
    });

    expect(table[0]?.teamId).toBe("team-b");
    expect(table[0]?.points).toBe(2);
    // Team B: (101 / 10) - (100 / 20) = 10.1 - 5.0 = +5.1000
    expect(table[0]?.netRunRate).toBe("5.1000");
    expect(table[1]?.netRunRate).toBe("-5.1000");
  });

  it("enriches live commentary with shot zone placement and no-ball basis", () => {
    const state = replayInnings({
      rules: T20_RULES,
      maxOvers: 20,
      targetRuns: null,
      deliveries: [
        {
          sequenceNumber: 1,
          strikerId: B1,
          nonStrikerId: B2,
          bowlerId: BW1,
          runsBatter: 4,
          extraType: "noball",
          runsExtras: 1,
          isWicket: false,
          wicketType: "none",
          shotZone: "Deep Mid-Wicket",
          noBallReason: "Waist-high full toss",
        },
        {
          sequenceNumber: 2,
          strikerId: B1,
          nonStrikerId: B2,
          bowlerId: BW1,
          runsBatter: 6,
          extraType: "none",
          runsExtras: 0,
          isWicket: false,
          wicketType: "none",
          shotZone: "Long-On",
        },
      ],
    });

    expect(state.deliveriesMeta[0]?.commentaryText).toContain("Waist-high full toss");
    expect(state.deliveriesMeta[0]?.commentaryText).toContain("Deep Mid-Wicket");
    expect(state.deliveriesMeta[0]?.commentaryText).toContain("FOUR");
    expect(state.deliveriesMeta[1]?.commentaryText).toContain("Long-On");
    expect(state.deliveriesMeta[1]?.commentaryText).toContain("SIX");
  });
});
