import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

import {
  mintMatchTokenRequest,
  publishMatchEvent,
} from "../realtime/ably";
import { GET as tokenGet } from "../../app/api/realtime/token/route";
import type { MatchScorecardSnapshot } from "../scoring/service";

const MATCH_ID = "99999999-9999-4999-8999-999999999999";

const SAMPLE_SNAPSHOT: MatchScorecardSnapshot = {
  match: {
    id: MATCH_ID,
    tournamentId: "11111111-1111-4111-8111-111111111111",
    matchNumber: 1,
    stageLabel: "Final",
    venue: "Realtime Oval",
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
  innings: [],
  commentary: [],
};

describe("Phase 7 Ably Realtime Token Scoping & Polling Fallback", () => {
  const originalKey = process.env.ABLY_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.ABLY_API_KEY;
    } else {
      process.env.ABLY_API_KEY = originalKey;
    }
  });

  it("gracefully switches to polling mode when ABLY_API_KEY is unconfigured", async () => {
    delete process.env.ABLY_API_KEY;

    const tokenRes = await mintMatchTokenRequest({
      matchId: MATCH_ID,
      scope: "live",
      clientId: "viewer-test",
    });
    expect(tokenRes).toEqual({ enabled: false, mode: "polling" });

    const apiRes = await tokenGet(
      new Request(`http://localhost:3000/api/realtime/token?matchId=${MATCH_ID}&scope=live`),
    );
    expect(apiRes.status).toBe(200);
    expect(await apiRes.json()).toEqual({ enabled: false, mode: "polling" });

    const pub = await publishMatchEvent("ball_recorded", SAMPLE_SNAPSHOT);
    expect(pub.published).toBe(false);
  });

  it("mints subscribe-only Ably TokenRequest for public live viewers", async () => {
    process.env.ABLY_API_KEY = "dummyApp.dummyKeyId:dummySecretValue123456";

    const minted = await mintMatchTokenRequest({
      matchId: MATCH_ID,
      scope: "live",
      clientId: "viewer-abc",
    });

    expect(minted.enabled).toBe(true);
    if (minted.enabled) {
      expect(minted.channel).toBe(`match:${MATCH_ID}:live`);
      const capability = JSON.parse(minted.tokenRequest.capability ?? "{}") as Record<
        string,
        string[]
      >;
      expect(capability[`match:${MATCH_ID}:live`]).toEqual(["subscribe"]);
      expect(capability[`match:${MATCH_ID}:ops`]).toBeUndefined();
      expect(minted.tokenRequest.mac).toBeTruthy();
    }
  });

  it("blocks unauthenticated officials requesting ops channel token", async () => {
    process.env.ABLY_API_KEY = "dummyApp.dummyKeyId:dummySecretValue123456";

    const res = await tokenGet(
      new Request(`http://localhost:3000/api/realtime/token?matchId=${MATCH_ID}&scope=ops`),
    );
    expect(res.status).toBe(401);
  });
});
