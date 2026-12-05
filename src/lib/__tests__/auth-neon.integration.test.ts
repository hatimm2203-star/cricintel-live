import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

import { getAuth, resetAuthInstanceForTests } from "../auth";
import { setPasswordResetDispatchHook } from "../auth-reset-hook";
import { getDb, getPool } from "../db";
import {
  auditLogs,
  matches,
  teams,
  tournaments,
  userRoleAssignments,
  users,
} from "../db/schema";
import { GET as sessionContextGet } from "../../app/api/auth/session-context/route";
import {
  GET as adminRolesGet,
  POST as adminRolesPost,
} from "../../app/api/admin/roles/route";
import { GET as privateTournamentGet } from "../../app/api/tournaments/[tournamentId]/private/route";
import { GET as matchOfficialAccessGet } from "../../app/api/matches/[matchId]/official-access/route";

const hasDatabase = Boolean(
  process.env.DATABASE_URL?.trim() && process.env.BETTER_AUTH_SECRET?.trim(),
);

function extractSessionCookieHeader(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const parts = setCookieHeader.split(/,(?=[^;]+=[^;]+)/);
  return parts.map((p) => p.split(";")[0]!.trim()).join("; ");
}

describe.skipIf(!hasDatabase)("Phase 3 Better Auth + Neon Scoped RBAC Integration", () => {
  const runSuffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const adminEmail = `phase3-admin-${runSuffix}@cricintel.test`;
  const outsiderEmail = `phase3-outsider-${runSuffix}@cricintel.test`;
  const initialPassword = "InitialPass#2026";
  const rotatedPassword = "RotatedPass#2026";

  const createdUserIds: string[] = [];
  let tournament1Id = "";
  let tournament2Id = "";
  let match1Id = "";
  let team1Id = "";
  let team2Id = "";
  let adminCookie = "";
  let outsiderCookie = "";
  let adminUserId = "";
  let outsiderUserId = "";

  beforeAll(async () => {
    resetAuthInstanceForTests();
    const db = getDb();

    const [t1, t2] = await db
      .insert(tournaments)
      .values([
        {
          slug: `test-t1-${runSuffix}`,
          name: "Test Tournament One",
          season: "2026",
          format: "T20",
          status: "active",
        },
        {
          slug: `test-t2-${runSuffix}`,
          name: "Test Tournament Two",
          season: "2026",
          format: "T20",
          status: "active",
        },
      ])
      .returning();
    tournament1Id = t1.id;
    tournament2Id = t2.id;

    const [tm1, tm2] = await db
      .insert(teams)
      .values([
        { name: `Test Team A ${runSuffix}`, shortCode: `TA${runSuffix.slice(-3)}` },
        { name: `Test Team B ${runSuffix}`, shortCode: `TB${runSuffix.slice(-3)}` },
      ])
      .returning();
    team1Id = tm1.id;
    team2Id = tm2.id;

    const [m1] = await db
      .insert(matches)
      .values({
        tournamentId: tournament1Id,
        matchNumber: 1,
        homeTeamId: team1Id,
        awayTeamId: team2Id,
        venue: "Test Oval",
        scheduledStart: new Date(Date.now() + 3600_000),
      })
      .returning();
    match1Id = m1.id;
  }, 30_000);

  afterAll(async () => {
    setPasswordResetDispatchHook(null);
    const db = getDb();
    if (createdUserIds.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    if (tournament1Id || tournament2Id) {
      await db
        .delete(tournaments)
        .where(inArray(tournaments.id, [tournament1Id, tournament2Id].filter(Boolean)));
    }
    if (team1Id || team2Id) {
      await db
        .delete(teams)
        .where(inArray(teams.id, [team1Id, team2Id].filter(Boolean)));
    }
    await getPool().end();
  }, 30_000);

  it("serves /api/auth/ok and registers/logs in/logs out users securely", async () => {
    const auth = getAuth();

    const okRes = await auth.handler(new Request("http://localhost:3000/api/auth/ok"));
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true });

    // 1. Unauthenticated access to protected session-context must fail 401
    const unauthCtx = await sessionContextGet(
      new Request("http://localhost:3000/api/auth/session-context"),
    );
    expect(unauthCtx.status).toBe(401);

    // 2. Register admin candidate + outsider candidate via Better Auth sign-up
    const signUpAdmin = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Phase3 Admin",
          email: adminEmail,
          password: initialPassword,
        }),
      }),
    );
    expect(signUpAdmin.status).toBe(200);
    const adminBody = (await signUpAdmin.json()) as {
      user: { id: string; email: string; password?: string };
    };
    expect(adminBody.user.password).toBeUndefined();
    adminUserId = adminBody.user.id;
    createdUserIds.push(adminUserId);
    adminCookie = extractSessionCookieHeader(signUpAdmin.headers.get("set-cookie"));
    expect(adminCookie).toContain("better-auth.session_token");

    const signUpOutsider = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Phase3 Outsider",
          email: outsiderEmail,
          password: initialPassword,
        }),
      }),
    );
    expect(signUpOutsider.status).toBe(200);
    const outsiderBody = (await signUpOutsider.json()) as { user: { id: string } };
    outsiderUserId = outsiderBody.user.id;
    createdUserIds.push(outsiderUserId);
    outsiderCookie = extractSessionCookieHeader(signUpOutsider.headers.get("set-cookie"));

    // 3. Wrong password must fail
    const badLogin = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: adminEmail,
          password: "WrongPassword#999",
        }),
      }),
    );
    expect(badLogin.status).toBe(401);

    // 4. Session context exposes sanitized user + automatic viewer role
    const ctxRes = await sessionContextGet(
      new Request("http://localhost:3000/api/auth/session-context", {
        headers: { cookie: adminCookie },
      }),
    );
    expect(ctxRes.status).toBe(200);
    const ctxJson = (await ctxRes.json()) as {
      user: Record<string, unknown>;
      assignments: Array<{ role: string; scopeType: string }>;
    };
    expect(ctxJson.user.password).toBeUndefined();
    expect(ctxJson.assignments.some((a) => a.role === "viewer" && a.scopeType === "global")).toBe(
      true,
    );
  }, 30_000);

  it("enforces scoped tournament/match authorization and rejects unauthorized access", async () => {
    const db = getDb();

    // Assign adminUserId as tournament_admin strictly on tournament1Id
    await db.insert(userRoleAssignments).values({
      userId: adminUserId,
      role: "tournament_admin",
      scopeType: "tournament",
      scopeId: tournament1Id,
    });

    // Outsider (viewer only) must get 403 on private tournament, match official, and admin roles
    const outsiderT1 = await privateTournamentGet(
      new Request(`http://localhost:3000/api/tournaments/${tournament1Id}/private`, {
        headers: { cookie: outsiderCookie },
      }),
      { params: Promise.resolve({ tournamentId: tournament1Id }) },
    );
    expect(outsiderT1.status).toBe(403);

    const outsiderMatch = await matchOfficialAccessGet(
      new Request(`http://localhost:3000/api/matches/${match1Id}/official-access`, {
        headers: { cookie: outsiderCookie },
      }),
      { params: Promise.resolve({ matchId: match1Id }) },
    );
    expect(outsiderMatch.status).toBe(403);

    const outsiderRoles = await adminRolesGet(
      new Request(
        `http://localhost:3000/api/admin/roles?scopeType=tournament&scopeId=${tournament1Id}`,
        { headers: { cookie: outsiderCookie } },
      ),
    );
    expect(outsiderRoles.status).toBe(403);

    // adminUserId CAN access tournament1 private & match1 (inside tournament1)
    const adminT1 = await privateTournamentGet(
      new Request(`http://localhost:3000/api/tournaments/${tournament1Id}/private`, {
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ tournamentId: tournament1Id }) },
    );
    expect(adminT1.status).toBe(200);

    const adminMatch = await matchOfficialAccessGet(
      new Request(`http://localhost:3000/api/matches/${match1Id}/official-access`, {
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ matchId: match1Id }) },
    );
    expect(adminMatch.status).toBe(200);

    // adminUserId MUST be blocked (403) from tournament2 private!
    const adminT2 = await privateTournamentGet(
      new Request(`http://localhost:3000/api/tournaments/${tournament2Id}/private`, {
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ tournamentId: tournament2Id }) },
    );
    expect(adminT2.status).toBe(403);

    // adminUserId MUST be blocked (403) from elevating to super_admin or assigning on T2
    const escalateRes = await adminRolesPost(
      new Request("http://localhost:3000/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          targetUserId: outsiderUserId,
          role: "super_admin",
          scopeType: "tournament",
          scopeId: tournament1Id,
        }),
      }),
    );
    expect(escalateRes.status).toBe(403);

    const crossTournamentAssign = await adminRolesPost(
      new Request("http://localhost:3000/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          targetUserId: outsiderUserId,
          role: "scorer",
          scopeType: "tournament",
          scopeId: tournament2Id,
        }),
      }),
    );
    expect(crossTournamentAssign.status).toBe(403);

    // adminUserId CAN assign scorer on match1 (inside tournament1)
    const validMatchAssign = await adminRolesPost(
      new Request("http://localhost:3000/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          targetUserId: outsiderUserId,
          role: "scorer",
          scopeType: "match",
          scopeId: match1Id,
        }),
      }),
    );
    expect(validMatchAssign.status).toBe(201);

    // Now outsider can access match1 official-access, yet STILL cannot access tournament2
    const nowAuthorizedMatch = await matchOfficialAccessGet(
      new Request(`http://localhost:3000/api/matches/${match1Id}/official-access`, {
        headers: { cookie: outsiderCookie },
      }),
      { params: Promise.resolve({ matchId: match1Id }) },
    );
    expect(nowAuthorizedMatch.status).toBe(200);
  }, 30_000);

  it("supports password recovery flow and invalidates session on sign-out", async () => {
    const auth = getAuth();
    let capturedToken = "";

    setPasswordResetDispatchHook((payload) => {
      if (payload.email === outsiderEmail) {
        capturedToken = payload.token;
      }
    });

    const resetReq = await auth.handler(
      new Request("http://localhost:3000/api/auth/request-password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: outsiderEmail,
          redirectTo: "/reset-password",
        }),
      }),
    );
    expect(resetReq.status).toBe(200);
    expect(capturedToken.length).toBeGreaterThan(10);

    const resetRes = await auth.handler(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword: rotatedPassword,
          token: capturedToken,
        }),
      }),
    );
    expect(resetRes.status).toBe(200);

    // Old password rejected, new password succeeds
    const oldPassLogin = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: outsiderEmail, password: initialPassword }),
      }),
    );
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: outsiderEmail, password: rotatedPassword }),
      }),
    );
    expect(newPassLogin.status).toBe(200);
    const freshCookie = extractSessionCookieHeader(newPassLogin.headers.get("set-cookie"));

    // Sign out invalidates the session
    const logoutRes = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-out", {
        method: "POST",
        headers: { cookie: freshCookie },
      }),
    );
    expect(logoutRes.status).toBe(200);

    const db = getDb();
    const userRow = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, outsiderUserId))
      .limit(1);
    expect(userRow).toHaveLength(1);

    const afterLogoutCtx = await sessionContextGet(
      new Request("http://localhost:3000/api/auth/session-context", {
        headers: { cookie: freshCookie },
      }),
    );
    expect(afterLogoutCtx.status).toBe(401);
  }, 30_000);
});
