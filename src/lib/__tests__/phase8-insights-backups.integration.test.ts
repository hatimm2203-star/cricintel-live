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
  matches,
  teams,
  tournaments,
  userRoleAssignments,
  users,
} from "../db/schema";
import { GET as standingsGet, POST as standingsRecomputePost } from "../../app/api/tournaments/[tournamentId]/standings/route";
import { GET as insightsGet, POST as insightsPost } from "../../app/api/matches/[matchId]/insights/route";
import { GET as notificationsGet, PATCH as notificationsPatch } from "../../app/api/notifications/route";
import { GET as backupsGet } from "../../app/api/admin/backups/route";
import { GET as auditGet } from "../../app/api/admin/audit/route";
import { GET as adminUsersGet, PATCH as adminUsersPatch } from "../../app/api/admin/users/route";
import { PATCH as broadcastPatch } from "../../app/api/matches/[matchId]/broadcast/route";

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

describe.skipIf(!hasDatabase)("Phase 8 Standings, AI Insights, Notifications & Backups", () => {
  const suffix = `${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const createdUserIds: string[] = [];
  let tournamentId = "";
  let teamAId = "";
  let teamBId = "";
  let matchId = "";
  let adminCookie = "";
  let viewerCookie = "";
  let adminUserId = "";
  let viewerUserId = "";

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
            name: `Phase8 ${tag}`,
            email: `p8-${tag}-${suffix}@cricintel.test`,
            password: "Phase8Password#2026",
          }),
        }),
      );
      const data = (await res.json()) as { user: { id: string } };
      createdUserIds.push(data.user.id);
      return { id: data.user.id, cookie: cookieFrom(res) };
    };

    const [adm, vwr] = await Promise.all([makeUser("admin"), makeUser("viewer")]);
    adminCookie = adm.cookie;
    viewerCookie = vwr.cookie;
    adminUserId = adm.id;
    viewerUserId = vwr.id;

    const [t] = await db
      .insert(tournaments)
      .values({
        slug: `p8-t-${suffix}`,
        name: `Phase 8 Cup ${suffix}`,
        season: "2026",
        format: "T20",
        status: "active",
      })
      .returning();
    tournamentId = t.id;

    const [ta, tb] = await db
      .insert(teams)
      .values([
        { name: `P8 One ${suffix}`, shortCode: `P${suffix.slice(-4)}` },
        { name: `P8 Two ${suffix}`, shortCode: `Q${suffix.slice(-4)}` },
      ])
      .returning();
    teamAId = ta.id;
    teamBId = tb.id;

    const [m] = await db
      .insert(matches)
      .values({
        tournamentId,
        matchNumber: 1,
        homeTeamId: teamAId,
        awayTeamId: teamBId,
        venue: "Analytics Park",
        scheduledStart: new Date(),
      })
      .returning();
    matchId = m.id;

    await db.insert(userRoleAssignments).values({
      userId: adm.id,
      role: "tournament_admin",
      scopeType: "tournament",
      scopeId: tournamentId,
    });
  }, 30_000);

  afterAll(async () => {
    const db = getDb();
    if (tournamentId) {
      await db.delete(tournaments).where(eq(tournaments.id, tournamentId));
    }
    if (teamAId || teamBId) {
      await db.delete(teams).where(inArray(teams.id, [teamAId, teamBId].filter(Boolean)));
    }
    if (createdUserIds.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  }, 30_000);

  it("enforces scoped RBAC on backups, audit logs, standings recompute, AI insights, and notifications", async () => {
    // 1. Viewer cannot export backups or read audit logs
    const vwrBackup = await backupsGet(
      new Request(`http://localhost:3000/api/admin/backups?tournamentId=${tournamentId}`, {
        headers: { cookie: viewerCookie },
      }),
    );
    expect(vwrBackup.status).toBe(403);

    const vwrAudit = await auditGet(
      new Request(`http://localhost:3000/api/admin/audit?tournamentId=${tournamentId}`, {
        headers: { cookie: viewerCookie },
      }),
    );
    expect(vwrAudit.status).toBe(403);

    // 2. Scoped tournament_admin CAN export tournament backup (with zero user credentials!)
    const admBackup = await backupsGet(
      new Request(`http://localhost:3000/api/admin/backups?tournamentId=${tournamentId}`, {
        headers: { cookie: adminCookie },
      }),
    );
    expect(admBackup.status).toBe(200);
    const backupText = await admBackup.text();
    const backupJson = JSON.parse(backupText) as {
      tournaments: unknown[];
      users?: unknown;
      sessions?: unknown;
    };
    expect(backupJson.tournaments).toHaveLength(1);
    expect(backupJson.users).toBeUndefined();
    expect(backupJson.sessions).toBeUndefined();

    // Global platform backup is blocked for tournament-only admin
    const globalBackup = await backupsGet(
      new Request("http://localhost:3000/api/admin/backups", {
        headers: { cookie: adminCookie },
      }),
    );
    expect(globalBackup.status).toBe(403);

    // 3. Standings recompute & public read
    const recomputeRes = await standingsRecomputePost(
      new Request(`http://localhost:3000/api/tournaments/${tournamentId}/standings`, {
        method: "POST",
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ tournamentId }) },
    );
    expect(recomputeRes.status).toBe(200);

    const pubStandings = await standingsGet(
      new Request(`http://localhost:3000/api/tournaments/${tournamentId}/standings`),
      { params: Promise.resolve({ tournamentId }) },
    );
    expect(pubStandings.status).toBe(200);

    // 4. Read-only AI insight generation & retrieval
    const genInsight = await insightsPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/insights`, {
        method: "POST",
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(genInsight.status).toBe(201);

    const readInsight = await insightsGet(
      new Request(`http://localhost:3000/api/matches/${matchId}/insights`),
      { params: Promise.resolve({ matchId }) },
    );
    expect(readInsight.status).toBe(200);

    // 5. Personal notification preferences update
    const notifPatch = await notificationsPatch(
      new Request("http://localhost:3000/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: viewerCookie },
        body: JSON.stringify({ preferences: { wicketAlerts: false } }),
      }),
    );
    expect(notifPatch.status).toBe(200);

    const notifGet = await notificationsGet(
      new Request("http://localhost:3000/api/notifications", {
        headers: { cookie: viewerCookie },
      }),
    );
    expect(notifGet.status).toBe(200);
    const notifJson = (await notifGet.json()) as {
      preferences: { wicketAlerts: boolean };
    };
    expect(notifJson.preferences.wicketAlerts).toBe(false);

    // 5b. YouTube Live Broadcast metadata RBAC & persistence
    const denyBroadcast = await broadcastPatch(
      new Request(`http://localhost:3000/api/matches/${matchId}/broadcast`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: viewerCookie },
        body: JSON.stringify({
          youtubeLiveUrl: "https://www.youtube.com/watch?v=test123",
          youtubeBroadcastStatus: "live",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(denyBroadcast.status).toBe(403);

    const allowBroadcast = await broadcastPatch(
      new Request(`http://localhost:3000/api/matches/${matchId}/broadcast`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          youtubeLiveUrl: "https://www.youtube.com/watch?v=test123",
          youtubeBroadcastStatus: "live",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(allowBroadcast.status).toBe(200);
    const broadcastJson = (await allowBroadcast.json()) as {
      match: { youtubeLiveUrl: string | null; youtubeBroadcastStatus: string };
    };
    expect(broadcastJson.match.youtubeLiveUrl).toBe(
      "https://www.youtube.com/watch?v=test123",
    );
    expect(broadcastJson.match.youtubeBroadcastStatus).toBe("live");

    // 6. /api/admin/users requires global super_admin / global role.assign
    const denyUsersGet = await adminUsersGet(
      new Request("http://localhost:3000/api/admin/users", {
        headers: { cookie: adminCookie },
      }),
    );
    expect(denyUsersGet.status).toBe(403);

    const db = getDb();
    await db
      .insert(userRoleAssignments)
      .values({
        userId: adminUserId,
        role: "super_admin",
        scopeType: "global",
        scopeId: null,
      })
      .onConflictDoNothing();

    const superUsersGet = await adminUsersGet(
      new Request("http://localhost:3000/api/admin/users", {
        headers: { cookie: adminCookie },
      }),
    );
    expect(superUsersGet.status).toBe(200);

    const suspendViewer = await adminUsersPatch(
      new Request("http://localhost:3000/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ userId: viewerUserId, isActive: false }),
      }),
    );
    expect(suspendViewer.status).toBe(200);

    const reactivateViewer = await adminUsersPatch(
      new Request("http://localhost:3000/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ userId: viewerUserId, isActive: true }),
      }),
    );
    expect(reactivateViewer.status).toBe(200);
  }, 45_000);
});
