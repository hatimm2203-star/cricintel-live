import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import * as schema from "../db/schema";
import { APP_ROLES, ROLE_PERMISSIONS, roleHasPermission } from "../rbac/permissions";

describe("Phase 2 Drizzle schema and RBAC catalog", () => {
  it("exports all 30 core domain, auth, scoring, and audit tables", () => {
    const tables = [
      schema.users,
      schema.sessions,
      schema.accounts,
      schema.verifications,
      schema.userRoleAssignments,
      schema.rolePermissions,
      schema.mediaAssets,
      schema.tournaments,
      schema.tournamentRules,
      schema.tournamentGroups,
      schema.teams,
      schema.tournamentTeams,
      schema.players,
      schema.teamSquadMembers,
      schema.matches,
      schema.matchOfficials,
      schema.matchPlayingXis,
      schema.innings,
      schema.deliveries,
      schema.deliveryCorrections,
      schema.battingScorecards,
      schema.bowlingScorecards,
      schema.partnerships,
      schema.fallOfWickets,
      schema.commentaryEvents,
      schema.standings,
      schema.aiInsights,
      schema.notifications,
      schema.notificationPreferences,
      schema.auditLogs,
    ];

    const names = tables.map((table) => getTableName(table));
    expect(names).toHaveLength(30);
    expect(new Set(names).size).toBe(30);
    expect(names).toContain("deliveries");
    expect(names).toContain("delivery_corrections");
    expect(names).toContain("user_role_assignments");
  });

  it("enforces least-privilege permissions across all 10 roles", () => {
    expect(APP_ROLES).toHaveLength(10);
    for (const role of APP_ROLES) {
      expect(ROLE_PERMISSIONS[role].length).toBeGreaterThan(0);
    }

    expect(roleHasPermission("super_admin", "scoring.record")).toBe(true);
    expect(roleHasPermission("super_admin", "backup.export")).toBe(true);
    expect(roleHasPermission("scorer", "scoring.record")).toBe(true);
    expect(roleHasPermission("scorer", "scoring.undo")).toBe(true);
    expect(roleHasPermission("scorer", "tournament.manage")).toBe(false);
    expect(roleHasPermission("viewer", "public.read")).toBe(true);
    expect(roleHasPermission("viewer", "scoring.record")).toBe(false);
    expect(roleHasPermission("captain", "match.submit_xi")).toBe(true);
    expect(roleHasPermission("match_referee", "match.finalize")).toBe(true);
  });
});
