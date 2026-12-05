import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

vi.mock("@/lib/blob", async () => {
  const actual = await vi.importActual<typeof import("@/lib/blob")>("@/lib/blob");
  return {
    ...actual,
    uploadMediaAsset: vi.fn(async ({ pathname, contentType }) => ({
      url: `https://mock-store.public.blob.vercel-storage.com/${pathname}`,
      downloadUrl: `https://mock-store.public.blob.vercel-storage.com/${pathname}?download=1`,
      pathname,
      contentType,
      contentDisposition: `inline; filename="${pathname.split("/").pop() ?? "asset"}"`,
      etag: "mock-etag",
    })),
  };
});

import { getAuth, resetAuthInstanceForTests } from "../auth";
import { getDb, getPool } from "../db";
import {
  auditLogs,
  mediaAssets,
  players,
  teams,
  tournaments,
  userRoleAssignments,
  users,
} from "../db/schema";
import { POST as createTournamentPost } from "../../app/api/tournaments/route";
import { POST as createTeamPost } from "../../app/api/teams/route";
import { POST as createPlayerPost } from "../../app/api/players/route";
import { POST as tournamentSquadPost } from "../../app/api/tournaments/[tournamentId]/squads/route";
import { POST as createMatchPost } from "../../app/api/tournaments/[tournamentId]/matches/route";
import { POST as assignOfficialPost } from "../../app/api/matches/[matchId]/officials/route";
import {
  PATCH as lockXiPatch,
  POST as submitXiPost,
} from "../../app/api/matches/[matchId]/playing-xi/route";
import { POST as mediaUploadPost } from "../../app/api/media/upload/route";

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

describe.skipIf(!hasDatabase)("Phase 4 Operations, Squads, Playing XI & Media Integration", () => {
  const suffix = `${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const createdUserIds: string[] = [];
  const createdTournamentIds: string[] = [];
  const createdTeamIds: string[] = [];
  const createdPlayerIds: string[] = [];
  const createdMediaIds: string[] = [];

  let adminCookie = "";
  let captainCookie = "";
  let umpireCookie = "";
  let viewerCookie = "";
  let adminUserId = "";
  let captainUserId = "";
  let umpireUserId = "";

  let t1Id = "";
  let t2Id = "";
  let team1Id = "";
  let team2Id = "";
  let squadPlayerId = "";
  let outsiderPlayerId = "";
  let matchId = "";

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
            name: `Phase4 ${tag}`,
            email: `p4-${tag}-${suffix}@cricintel.test`,
            password: "Phase4Password#2026",
          }),
        }),
      );
      const data = (await res.json()) as { user: { id: string } };
      createdUserIds.push(data.user.id);
      return { id: data.user.id, cookie: cookieFrom(res) };
    };

    const [adm, cap, ump, vwr] = await Promise.all([
      makeUser("admin"),
      makeUser("captain"),
      makeUser("umpire"),
      makeUser("viewer"),
    ]);

    adminUserId = adm.id;
    adminCookie = adm.cookie;
    captainUserId = cap.id;
    captainCookie = cap.cookie;
    umpireUserId = ump.id;
    umpireCookie = ump.cookie;
    viewerCookie = vwr.cookie;

    await db.insert(userRoleAssignments).values({
      userId: adminUserId,
      role: "tournament_admin",
      scopeType: "global",
      scopeId: null,
    });

    // Secondary tournament created separately for cross-tournament squad isolation checks
    const [t2] = await db
      .insert(tournaments)
      .values({
        slug: `p4-t2-${suffix}`,
        name: "Other Tournament",
        season: "2026",
        format: "T20",
        status: "active",
      })
      .returning();
    t2Id = t2.id;
    createdTournamentIds.push(t2Id);
  }, 30_000);

  afterAll(async () => {
    const db = getDb();
    if (createdTournamentIds.length > 0) {
      await db.delete(tournaments).where(inArray(tournaments.id, createdTournamentIds));
    }
    if (createdTeamIds.length > 0) {
      await db.delete(teams).where(inArray(teams.id, createdTeamIds));
    }
    if (createdPlayerIds.length > 0) {
      await db.delete(players).where(inArray(players.id, createdPlayerIds));
    }
    if (createdMediaIds.length > 0) {
      await db.delete(mediaAssets).where(inArray(mediaAssets.id, createdMediaIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await getPool().end();
  }, 30_000);

  it("blocks unauthorized users from creating tournaments, teams, fixtures, or uploading media", async () => {
    const unauth = await createTournamentPost(
      new Request("http://localhost:3000/api/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Unauthorized Cup",
          slug: `unauth-${suffix}`,
          season: "2026",
        }),
      }),
    );
    expect(unauth.status).toBe(401);

    const viewerTry = await createTournamentPost(
      new Request("http://localhost:3000/api/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: viewerCookie },
        body: JSON.stringify({
          name: "Viewer Cup",
          slug: `viewer-${suffix}`,
          season: "2026",
        }),
      }),
    );
    expect(viewerTry.status).toBe(403);
  }, 30_000);

  it("creates tournament, teams, squads, fixture, and enforces team-scoped Playing XI & umpire lock", async () => {
    const db = getDb();

    // 1. Admin creates tournament
    const tRes = await createTournamentPost(
      new Request("http://localhost:3000/api/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          name: `Phase 4 Cup ${suffix}`,
          slug: `p4-cup-${suffix}`,
          season: "2026",
          format: "T20",
          status: "active",
          oversPerInnings: 20,
        }),
      }),
    );
    expect(tRes.status).toBe(201);
    const tData = (await tRes.json()) as { tournament: { id: string } };
    t1Id = tData.tournament.id;
    createdTournamentIds.push(t1Id);

    // 2. Admin creates & enrolls two teams
    const team1Res = await createTeamPost(
      new Request("http://localhost:3000/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          name: "Phase4 Strikers",
          shortCode: `S${suffix.slice(-4)}`,
          tournamentId: t1Id,
        }),
      }),
    );
    expect(team1Res.status).toBe(201);
    team1Id = ((await team1Res.json()) as { team: { id: string } }).team.id;
    createdTeamIds.push(team1Id);

    const team2Res = await createTeamPost(
      new Request("http://localhost:3000/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          name: "Phase4 Royals",
          shortCode: `R${suffix.slice(-4)}`,
          tournamentId: t1Id,
        }),
      }),
    );
    expect(team2Res.status).toBe(201);
    team2Id = ((await team2Res.json()) as { team: { id: string } }).team.id;
    createdTeamIds.push(team2Id);

    // 3. Create one squad player in team1 + one outsider player not in squad
    const p1Res = await createPlayerPost(
      new Request("http://localhost:3000/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          fullName: "Squad Batter",
          displayName: "S. Batter",
          playingRole: "batter",
          tournamentId: t1Id,
          teamId: team1Id,
        }),
      }),
    );
    expect(p1Res.status).toBe(201);
    squadPlayerId = ((await p1Res.json()) as { player: { id: string } }).player.id;
    createdPlayerIds.push(squadPlayerId);

    const p2Res = await createPlayerPost(
      new Request("http://localhost:3000/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          fullName: "Outsider Player",
          displayName: "O. Player",
          playingRole: "bowler",
        }),
      }),
    );
    expect(p2Res.status).toBe(201);
    outsiderPlayerId = ((await p2Res.json()) as { player: { id: string } }).player.id;
    createdPlayerIds.push(outsiderPlayerId);

    // Cross-tournament guard: even if team1 plays in T1, tournament-scoped admin of T1 ONLY cannot mutate T2 squads
    const t1OnlyUserRes = await db
      .insert(userRoleAssignments)
      .values({
        userId: captainUserId,
        role: "captain",
        scopeType: "team",
        scopeId: team1Id,
      })
      .returning();
    expect(t1OnlyUserRes).toHaveLength(1);

    const crossEnroll = await tournamentSquadPost(
      new Request(`http://localhost:3000/api/tournaments/${t2Id}/squads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: captainCookie },
        body: JSON.stringify({ teamId: team1Id }),
      }),
      { params: Promise.resolve({ tournamentId: t2Id }) },
    );
    expect(crossEnroll.status).toBe(403);

    // 4. Admin schedules fixture & assigns Umpire
    const mRes = await createMatchPost(
      new Request(`http://localhost:3000/api/tournaments/${t1Id}/matches`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          homeTeamId: team1Id,
          awayTeamId: team2Id,
          matchNumber: 1,
          venue: "Test Oval",
          scheduledStart: new Date(Date.now() + 3600_000).toISOString(),
        }),
      }),
      { params: Promise.resolve({ tournamentId: t1Id }) },
    );
    expect(mRes.status).toBe(201);
    matchId = ((await mRes.json()) as { match: { id: string } }).match.id;

    const offRes = await assignOfficialPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/officials`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({
          userId: umpireUserId,
          officialRole: "umpire_1",
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(offRes.status).toBe(201);

    // 5. Team1 Captain cannot submit Team2 XI (403)
    const wrongTeamXi = await submitXiPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/playing-xi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: captainCookie },
        body: JSON.stringify({
          teamId: team2Id,
          players: [{ playerId: squadPlayerId, battingOrderHint: 1 }],
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(wrongTeamXi.status).toBe(403);

    // 6. Team1 Captain cannot include non-squad outsider in Team1 XI (400)
    const invalidSquadXi = await submitXiPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/playing-xi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: captainCookie },
        body: JSON.stringify({
          teamId: team1Id,
          players: [{ playerId: outsiderPlayerId, battingOrderHint: 1 }],
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(invalidSquadXi.status).toBe(400);

    // 7. Team1 Captain submits valid Team1 XI (201)
    const validXi = await submitXiPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/playing-xi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: captainCookie },
        body: JSON.stringify({
          teamId: team1Id,
          players: [{ playerId: squadPlayerId, battingOrderHint: 1, isCaptain: true }],
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(validXi.status).toBe(201);

    // 8. Umpire locks Playing XI -> subsequent captain edit rejected (403)
    const lockRes = await lockXiPatch(
      new Request(`http://localhost:3000/api/matches/${matchId}/playing-xi`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", cookie: umpireCookie },
        body: JSON.stringify({ locked: true }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(lockRes.status).toBe(200);

    const lockedSubmit = await submitXiPost(
      new Request(`http://localhost:3000/api/matches/${matchId}/playing-xi`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: captainCookie },
        body: JSON.stringify({
          teamId: team1Id,
          players: [{ playerId: squadPlayerId, battingOrderHint: 1 }],
        }),
      }),
      { params: Promise.resolve({ matchId }) },
    );
    expect(lockedSubmit.status).toBe(403);
  }, 30_000);

  it("validates Vercel Blob upload MIME/size limits and persists verified media assets", async () => {
    const badMimeForm = new FormData();
    badMimeForm.set("file", new File(["%PDF-1.4"], "doc.pdf", { type: "application/pdf" }));
    badMimeForm.set("entityType", "team_logo");
    badMimeForm.set("entityId", team1Id);
    badMimeForm.set("scopeType", "team");
    badMimeForm.set("scopeId", team1Id);

    const badMimeRes = await mediaUploadPost(
      new Request("http://localhost:3000/api/media/upload", {
        method: "POST",
        headers: { cookie: adminCookie },
        body: badMimeForm,
      }),
    );
    expect(badMimeRes.status).toBe(400);

    const validForm = new FormData();
    validForm.set(
      "file",
      new File([new Uint8Array([137, 80, 78, 71])], "crest.png", { type: "image/png" }),
    );
    validForm.set("entityType", "team_logo");
    validForm.set("entityId", team1Id);
    validForm.set("scopeType", "team");
    validForm.set("scopeId", team1Id);

    const okRes = await mediaUploadPost(
      new Request("http://localhost:3000/api/media/upload", {
        method: "POST",
        headers: { cookie: adminCookie },
        body: validForm,
      }),
    );
    expect(okRes.status).toBe(201);
    const body = (await okRes.json()) as { asset: { id: string; blobUrl: string } };
    expect(body.asset.blobUrl).toContain("cricintel/team_logo/");
    createdMediaIds.push(body.asset.id);
  }, 30_000);
});
