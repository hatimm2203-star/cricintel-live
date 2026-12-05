import { existsSync } from "node:fs";
import { count } from "drizzle-orm";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}
import { getDb, getPool } from "./index";
import {
  players,
  rolePermissions,
  standings,
  teamSquadMembers,
  teams,
  tournamentGroups,
  tournamentRules,
  tournamentTeams,
  tournaments,
  matches,
} from "./schema";
import {
  APP_ROLES,
  PERMISSION_DESCRIPTIONS,
  ROLE_PERMISSIONS,
} from "../rbac/permissions";

export async function seedRolePermissions() {
  const db = getDb();
  const rows = APP_ROLES.flatMap((role) =>
    ROLE_PERMISSIONS[role].map((permissionKey) => ({
      role,
      permissionKey,
      description: PERMISSION_DESCRIPTIONS[permissionKey],
    })),
  );

  await db
    .insert(rolePermissions)
    .values(rows)
    .onConflictDoNothing({ target: [rolePermissions.role, rolePermissions.permissionKey] });

  return rows.length;
}

export async function seedDemoTournamentIfEmpty() {
  const db = getDb();
  const [{ total }] = await db.select({ total: count() }).from(tournaments);
  if (total > 0) {
    return { skipped: true as const, reason: "Tournaments already exist" };
  }

  const result = await db.transaction(async (tx) => {
    const [tournament] = await tx
      .insert(tournaments)
      .values({
        slug: "cricintel-inaugural-t20",
        name: "CricIntel Inaugural T20 Cup",
        season: "2026",
        format: "T20",
        status: "active",
        description: "Inaugural T20 exhibition tournament showcasing transactional live scoring.",
      })
      .returning();

    await tx.insert(tournamentRules).values({
      tournamentId: tournament.id,
      oversPerInnings: 20,
      maxOversPerBowler: 4,
      ballsPerOver: 6,
    });

    const [groupA] = await tx
      .insert(tournamentGroups)
      .values({
        tournamentId: tournament.id,
        name: "Group A",
        sortOrder: 1,
      })
      .returning();

    const [teamA, teamB] = await tx
      .insert(teams)
      .values([
        {
          name: "Emerald Strikers",
          shortCode: "EMS",
          primaryColor: "#10b981",
          secondaryColor: "#064e3b",
        },
        {
          name: "Cobalt Royals",
          shortCode: "CBR",
          primaryColor: "#3b82f6",
          secondaryColor: "#1e3a8a",
        },
      ])
      .returning();

    await tx.insert(tournamentTeams).values([
      { tournamentId: tournament.id, teamId: teamA.id, groupId: groupA.id, seedOrder: 1 },
      { tournamentId: tournament.id, teamId: teamB.id, groupId: groupA.id, seedOrder: 2 },
    ]);

    await tx.insert(standings).values([
      { tournamentId: tournament.id, groupId: groupA.id, teamId: teamA.id },
      { tournamentId: tournament.id, groupId: groupA.id, teamId: teamB.id },
    ]);

    const strikerPlayers = await tx
      .insert(players)
      .values([
        { fullName: "Aarav Sharma", displayName: "A. Sharma", playingRole: "batter", jerseyNumber: 18 },
        { fullName: "Rohan Verma", displayName: "R. Verma", playingRole: "wicketkeeper_batter", jerseyNumber: 7 },
        { fullName: "Vikram Patel", displayName: "V. Patel", playingRole: "all_rounder", jerseyNumber: 33 },
        { fullName: "Kabir Khan", displayName: "K. Khan", playingRole: "bowler", bowlingStyle: "right_arm_fast", jerseyNumber: 93 },
      ])
      .returning();

    const royalPlayers = await tx
      .insert(players)
      .values([
        { fullName: "Dev Mehta", displayName: "D. Mehta", playingRole: "batter", jerseyNumber: 45 },
        { fullName: "Arjun Nair", displayName: "A. Nair", playingRole: "wicketkeeper_batter", jerseyNumber: 12 },
        { fullName: "Siddharth Rao", displayName: "S. Rao", playingRole: "all_rounder", jerseyNumber: 8 },
        { fullName: "Imran Ali", displayName: "I. Ali", playingRole: "bowler", bowlingStyle: "left_arm_fast", jerseyNumber: 19 },
      ])
      .returning();

    await tx.insert(teamSquadMembers).values([
      ...strikerPlayers.map((p, idx) => ({
        tournamentId: tournament.id,
        teamId: teamA.id,
        playerId: p.id,
        squadRole: idx === 0 ? ("captain" as const) : idx === 1 ? ("wicketkeeper" as const) : ("player" as const),
      })),
      ...royalPlayers.map((p, idx) => ({
        tournamentId: tournament.id,
        teamId: teamB.id,
        playerId: p.id,
        squadRole: idx === 0 ? ("captain" as const) : idx === 1 ? ("wicketkeeper" as const) : ("player" as const),
      })),
    ]);

    const [fixture] = await tx
      .insert(matches)
      .values({
        tournamentId: tournament.id,
        groupId: groupA.id,
        matchNumber: 1,
        stageLabel: "Opening Match",
        homeTeamId: teamA.id,
        awayTeamId: teamB.id,
        venue: "CricIntel Central Oval",
        scheduledStart: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: "scheduled",
      })
      .returning();

    return { skipped: false as const, tournamentId: tournament.id, matchId: fixture.id };
  });

  return result;
}

async function main() {
  const permissionsCount = await seedRolePermissions();
  const demoResult =
    process.env.SEED_DEMO === "false"
      ? { skipped: true as const, reason: "SEED_DEMO=false" }
      : await seedDemoTournamentIfEmpty();

  console.log(
    JSON.stringify({
      ok: true,
      permissionsSeeded: permissionsCount,
      demo: demoResult,
    }),
  );
}

const isDirectRun =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith("seed.ts");

if (isDirectRun) {
  main()
    .then(async () => {
      await getPool().end();
    })
    .catch(async (err) => {
      console.error("Seed failed:", err);
      try {
        await getPool().end();
      } catch {
        // ignore pool teardown errors
      }
      process.exit(1);
    });
}
