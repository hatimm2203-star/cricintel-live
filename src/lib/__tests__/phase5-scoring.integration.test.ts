import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

import { getAuth, resetAuthInstanceForTests } from "../auth";
import { getDb, getPool } from "../db";
import {
  auditLogs,
  deliveryCorrections,
  players,
  standings,
  teams,
  tournamentRules,
  tournamentTeams,
  tournaments,
  userRoleAssignments,
  users,
} from "../db/schema";
import { matches } from "../db/schema/matches";
import { POST as matchStatePost } from "../../app/api/matches/[matchId]/state/route";
import { POST as recordDeliveryPost } from "../../app/api/matches/[matchId]/deliveries/route";
import {
  GET as correctionsGet,
  POST as correctionsPost,
} from "../../app/api/matches/[matchId]/corrections/route";
import { GET as scorecardGet } from "../../app/api/matches/[matchId]/scorecard/route";

const hasDatabase = Boolean(
  process.env.DATABASE_URL?.trim() && process.env.BETTER_AUTH_SECRET?.trim(),
);

function cookieFrom(res: Response): string {
  const header = res.headers.get("set-cookie");
  if (!header) return "";
  return header
    .split(/,(?=[^;]+=[^;]+)/)
    .map((p) => p.split(";")[0]!.trim())
    .join("; ");
}

describe.skipIf(!hasDatabase)("Phase 5 Neon Transactional Scoring, Idempotency & Replay", () => {
  const suffix = `${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const createdUserIds: string[] = [];
  let tournamentId = "";
  let teamAId = "";
  let teamBId = "";
  let matchId = "";
  const createdPlayerIds: string[] = [];

  let scorerCookie = "";
  let viewerCookie = "";
  let a1 = "";
  let a2 = "";
  let b1 = "";
  let b2 = "";
  let inn1Id = "";
  let inn2Id = "";
  let firstDeliveryId = "";

  beforeAll(async () => {
    resetAuthInstanceForTests();
    const auth = getAuth();
    const db = getDb();

    const makeUser = async (tag: string) => {
      const res = await auth.handler(
        new Request("http://localhost:3000/api/auth/sign-up/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `Phase5 ${tag}`,
            email: `p5-${tag}-${suffix}@cricintel.test`,
            password: "Phase5Password#2026",
          }),
        }),
      );
      const data = (await res.json()) as { user: { id: string } };
      createdUserIds.push(data.user.id);
      return { id: data.user.id, cookie: cookieFrom(res) };
    };

    const [scr, vwr] = await Promise.all([makeUser("scorer"), makeUser("viewer")]);
    scorerCookie = scr.cookie;
    viewerCookie = vwr.cookie;

    const [t] = await db
      .insert(tournaments)
      .values({
        slug: `p5-t-${suffix}`,
        name: `Phase 5 Scoring Cup ${suffix}`,
        season: "2026",
        format: "T20",
        status: "active",
      })
      .returning();
    tournamentId = t.id;

    await db.insert(tournamentRules).values({
      tournamentId,
      oversPerInnings: 2,
      maxOversPerBowler: 2,
      ballsPerOver: 6,
      winPoints: 2,
    });

    const [ta, tb] = await db
      .insert(teams)
      .values([
        { name: `P5 Alpha ${suffix}`, shortCode: `A${suffix.slice(-4)}` },
        { name: `P5 Beta ${suffix}`, shortCode: `B${suffix.slice(-4)}` },
      ])
      .returning();
    teamAId = ta.id;
    teamBId = tb.id;

    await db.insert(tournamentTeams).values([
      { tournamentId, teamId: teamAId },
      { tournamentId, teamId: teamBId },
    ]);

    const pRows = await db
      .insert(players)
      .values([
        { fullName: "Alpha One", displayName: "A. One", playingRole: "batter" },
        { fullName: "Alpha Two", displayName: "A. Two", playingRole: "batter" },
        { fullName: "Beta One", displayName: "B. One", playingRole: "bowler" },
        { fullName: "Beta Two", displayName: "B. Two", playingRole: "all_rounder" },
      ])
      .returning();
    a1 = pRows[0]!.id;
    a2 = pRows[1]!.id;
    b1 = pRows[2]!.id;
    b2 = pRows[3]!.id;
    createdPlayerIds.push(a1, a2, b1, b2);

    const [m] = await db
      .insert(matches)
      .values({
        tournamentId,
        matchNumber: 1,
        homeTeamId: teamAId,
        awayTeamId: teamBId,
        venue: "Scoring Lab",
        scheduledStart: new Date(),
      })
      .returning();
    matchId = m.id;

    await db.insert(userRoleAssignments).values({
      userId: scr.id,
      role: "scorer",
      scopeType: "match",
      scopeId: matchId,
    });
  }, 30_000);

  afterAll(async () => {
    const db = getDb();
    if (tournamentId) {
      await db.delete(tournaments).where(eq(tournaments.id, tournamentId));
    }
    if (teamAId || teamBId) {
      await db
        .delete(teams)
        .where(inArray(teams.id, [teamAId, teamBId].filter(Boolean)));
    }
    if (createdPlayerIds.length > 0) {
      await db.delete(players).where(inArray(players.id, createdPlayerIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  }, 30_000);

  it("executes atomic scoring, idempotency deduplication, 409 conflicts, undo/edit replay, and NRR standings", async () => {
    // 1. Viewer cannot record toss or ball
    const vwrToss = await matchStatePost(
      new Request(`http://localhost:3000/api/matches/${matchId}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: viewerCookie },
        body: JSON.stringify({
          action: "record_toss",
          tossWinnerTeamId: teamAId,
          tossDecision: "bat",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(vwrToss.status).toBe(403);

    // 2. Scorer records toss & starts Innings 1
    const tossRes = await matchStatePost(
      new Request(`http://localhost:3000/api/matches/${matchId}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          action: "record_toss",
          tossWinnerTeamId: teamAId,
          tossDecision: "bat",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(tossRes.status).toBe(200);

    const startInn1 = await matchStatePost(
      new Request(`http://localhost:3000/api/matches/${matchId}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          action: "start_innings",
          inningsNumber: 1,
          battingTeamId: teamAId,
          bowlingTeamId: teamBId,
          strikerId: a1,
          nonStrikerId: a2,
          bowlerId: b1,
          maxOvers: 1,
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(startInn1.status).toBe(201);
    const inn1Body = (await startInn1.json()) as {
      snapshot: { innings: Array<{ id: string }> };
    };
    inn1Id = inn1Body.snapshot.innings[0]!.id;

    // 3. Record Ball 1 (FOUR) with idempotency key
    const idemKey1 = `key-1-${suffix}`;
    const ball1Req = () =>
      recordDeliveryPost(
        new Request(`http://localhost:3000/api/matches/${matchId}/deliveries`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: scorerCookie },
          body: JSON.stringify({
            inningsId: inn1Id,
            idempotencyKey: idemKey1,
            expectedSequenceNumber: 1,
            strikerId: a1,
            nonStrikerId: a2,
            bowlerId: b1,
            runsBatter: 4,
            extraType: "none",
            runsExtras: 0,
            isWicket: false,
            wicketType: "none",
          }),
        }),
        { params: Promise.resolve({ matchId }) },
      );

    const b1Res = await ball1Req();
    expect(b1Res.status).toBe(201);
    const b1Json = (await b1Res.json()) as {
      duplicate: boolean;
      deliveryId: string;
      snapshot: { innings: Array<{ totalRuns: number; legalBalls: number }> };
    };
    expect(b1Json.duplicate).toBe(false);
    expect(b1Json.snapshot.innings[0]?.totalRuns).toBe(4);
    firstDeliveryId = b1Json.deliveryId;

    // Retry exact same idempotencyKey -> returns 200 duplicate without double-counting!
    const dupRes = await ball1Req();
    expect(dupRes.status).toBe(200);
    const dupJson = (await dupRes.json()) as {
      duplicate: boolean;
      snapshot: { innings: Array<{ totalRuns: number; legalBalls: number }> };
    };
    expect(dupJson.duplicate).toBe(true);
    expect(dupJson.snapshot.innings[0]?.totalRuns).toBe(4);
    expect(dupJson.snapshot.innings[0]?.legalBalls).toBe(1);

    // 4. Stale sequence conflict with DIFFERENT idempotency key -> 409 Conflict
    const conflictRes = await recordDeliveryPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/deliveries`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          inningsId: inn1Id,
          idempotencyKey: `key-conflict-${suffix}`,
          expectedSequenceNumber: 1, // Server is already at seq 1, expects 2!
          strikerId: a1,
          nonStrikerId: a2,
          bowlerId: b1,
          runsBatter: 1,
          extraType: "none",
          runsExtras: 0,
          isWicket: false,
          wicketType: "none",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(conflictRes.status).toBe(409);
    const conflictJson = (await conflictRes.json()) as {
      authoritativeSequenceNumber: number;
    };
    expect(conflictJson.authoritativeSequenceNumber).toBe(1);

    // 5. Edit ball 1 from 4 runs to 6 runs via correction API -> rebuilds projections + writes audit
    const editRes = await correctionsPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/corrections`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          actionType: "edit_delivery",
          inningsId: inn1Id,
          targetDeliveryId: firstDeliveryId,
          reason: "Boundary signal upgraded to SIX",
          patch: { runsBatter: 6 },
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(editRes.status).toBe(200);
    const editJson = (await editRes.json()) as {
      snapshot: { innings: Array<{ totalRuns: number }> };
    };
    expect(editJson.snapshot.innings[0]?.totalRuns).toBe(6);

    // 6. Record Ball 2 (2 runs) then Undo Latest Ball -> restores score cleanly back to 6!
    const ball2Res = await recordDeliveryPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/deliveries`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          inningsId: inn1Id,
          idempotencyKey: `key-2-${suffix}`,
          expectedSequenceNumber: 2,
          strikerId: a1,
          nonStrikerId: a2,
          bowlerId: b1,
          runsBatter: 2,
          extraType: "none",
          runsExtras: 0,
          isWicket: false,
          wicketType: "none",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(ball2Res.status).toBe(201);

    const undoRes = await correctionsPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/corrections`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          actionType: "undo_latest",
          inningsId: inn1Id,
          reason: "Misclick on last ball",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(undoRes.status).toBe(200);
    const undoJson = (await undoRes.json()) as {
      snapshot: { innings: Array<{ totalRuns: number; legalBalls: number }> };
    };
    expect(undoJson.snapshot.innings[0]?.totalRuns).toBe(6);
    expect(undoJson.snapshot.innings[0]?.legalBalls).toBe(1);

    // Check correction audit history endpoint
    const corrListRes = await correctionsGet(
      new Request(`http://localhost:3000/api/matches/${matchId}/corrections`, {
        headers: { cookie: scorerCookie },
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(corrListRes.status).toBe(200);
    const corrListJson = (await corrListRes.json()) as {
      corrections: Array<typeof deliveryCorrections.$inferSelect>;
    };
    expect(corrListJson.corrections.length).toBe(2);

    // Finish remaining 5 legal dots of 1-over Innings 1 (seq 2..6 after seq 2 was undone) -> 6/0 (1.0 ov)
    for (let seq = 2; seq <= 6; seq += 1) {
      const r = await recordDeliveryPost(
        new Request(`http://localhost:3000/api/matches/${matchId}/deliveries`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: scorerCookie },
          body: JSON.stringify({
            inningsId: inn1Id,
            idempotencyKey: `key-inn1-${seq}-${suffix}`,
            expectedSequenceNumber: seq,
            strikerId: a1,
            nonStrikerId: a2,
            bowlerId: b1,
            runsBatter: 0,
            extraType: "none",
            runsExtras: 0,
            isWicket: false,
            wicketType: "none",
          }),
        }),
        { params: Promise.resolve({ matchId }) },
      );
      expect(r.status).toBe(201);
    }

    // 7. Start 2nd innings (Target = 7) and chase with 6 + 1 -> completes match + updates standings!
    const startInn2 = await matchStatePost(
      new Request(`http://localhost:3000/api/matches/${matchId}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          action: "start_innings",
          inningsNumber: 2,
          battingTeamId: teamBId,
          bowlingTeamId: teamAId,
          strikerId: b1,
          nonStrikerId: b2,
          bowlerId: a1,
          maxOvers: 1,
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(startInn2.status).toBe(201);
    const inn2Json = (await startInn2.json()) as {
      snapshot: { innings: Array<{ id: string; targetRuns: number | null }> };
    };
    inn2Id = inn2Json.snapshot.innings[1]!.id;
    expect(inn2Json.snapshot.innings[1]?.targetRuns).toBe(7);

    await recordDeliveryPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/deliveries`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          inningsId: inn2Id,
          idempotencyKey: `key-inn2-1-${suffix}`,
          expectedSequenceNumber: 1,
          strikerId: b1,
          nonStrikerId: b2,
          bowlerId: a1,
          runsBatter: 6,
          extraType: "none",
          runsExtras: 0,
          isWicket: false,
          wicketType: "none",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );

    const chaseCompleteRes = await recordDeliveryPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/deliveries`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: scorerCookie },
        body: JSON.stringify({
          inningsId: inn2Id,
          idempotencyKey: `key-inn2-2-${suffix}`,
          expectedSequenceNumber: 2,
          strikerId: b1,
          nonStrikerId: b2,
          bowlerId: a1,
          runsBatter: 1,
          extraType: "none",
          runsExtras: 0,
          isWicket: false,
          wicketType: "none",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(chaseCompleteRes.status).toBe(201);

    // Public scorecard endpoint reflects completed match + result summary
    const pubScore = await scorecardGet(
      new Request(`http://localhost:3000/api/matches/${matchId}/scorecard`),
      { params: Promise.resolve({ matchId }) },
    );
    expect(pubScore.status).toBe(200);
    const pubJson = (await pubScore.json()) as {
      snapshot: {
        match: { status: string; winnerTeamId: string | null; resultSummary: string | null };
      };
    };
    expect(pubJson.snapshot.match.status).toBe("completed");
    expect(pubJson.snapshot.match.winnerTeamId).toBe(teamBId);
    expect(pubJson.snapshot.match.resultSummary).toContain("won by 10 wicket");

    // Standings table in Neon reflects Team B 2 pts and positive NRR!
    const db = getDb();
    const standingsRows = await db
      .select()
      .from(standings)
      .where(eq(standings.tournamentId, tournamentId));
    const teamBStand = standingsRows.find((s) => s.teamId === teamBId)!;
    expect(teamBStand.played).toBe(1);
    expect(teamBStand.won).toBe(1);
    expect(teamBStand.points).toBe(2);
    expect(Number(teamBStand.netRunRate)).toBeGreaterThan(0);
  }, 90_000);
});
