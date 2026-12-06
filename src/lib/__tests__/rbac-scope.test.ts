import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { APP_ROLES, ROLE_PERMISSIONS, roleHasPermission } from "../rbac/permissions";
import {
  canActorManageTargetRole,
  isAssignmentAuthorized,
  type ScopedRoleAssignment,
} from "../rbac/guard";
import { proxy } from "../../proxy";

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const TEAM_A = "33333333-3333-4333-8333-333333333333";
const TEAM_B = "44444444-4444-4444-8444-444444444444";
const MATCH_1 = "55555555-5555-4555-8555-555555555555";
const MATCH_2 = "66666666-6666-4666-8666-666666666666";

describe("Phase 3 Scoped RBAC & Proxy Guard", () => {
  it("covers all 10 roles with distinct permissions", () => {
    expect(APP_ROLES).toEqual([
      "super_admin",
      "tournament_admin",
      "scorer",
      "umpire",
      "match_referee",
      "team_manager",
      "captain",
      "coach_analyst",
      "player",
      "viewer",
    ]);

    expect(roleHasPermission("coach_analyst", "analytics.read_private")).toBe(true);
    expect(roleHasPermission("coach_analyst", "scoring.record")).toBe(false);
    expect(roleHasPermission("umpire", "match.verify_xi")).toBe(true);
    expect(roleHasPermission("umpire", "tournament.manage")).toBe(false);
    expect(roleHasPermission("player", "profile.edit_self")).toBe(true);
    expect(roleHasPermission("viewer", "public.read")).toBe(true);
    expect(ROLE_PERMISSIONS.viewer).toEqual(["public.read"]);
  });

  it("isolates tournament-scoped roles from other tournaments", () => {
    const t1Admin: ScopedRoleAssignment[] = [
      { role: "tournament_admin", scopeType: "tournament", scopeId: T1, expiresAt: null },
    ];

    expect(
      isAssignmentAuthorized(t1Admin, "tournament.manage", {
        scopeType: "tournament",
        scopeId: T1,
      }),
    ).toBe(true);

    // Must block access to Tournament T2
    expect(
      isAssignmentAuthorized(t1Admin, "tournament.manage", {
        scopeType: "tournament",
        scopeId: T2,
      }),
    ).toBe(false);

    // Must block global platform actions
    expect(
      isAssignmentAuthorized(t1Admin, "tournament.manage", {
        scopeType: "global",
      }),
    ).toBe(false);
  });

  it("supports hierarchical match access inside own tournament while blocking other matches", () => {
    const t1Admin: ScopedRoleAssignment[] = [
      { role: "tournament_admin", scopeType: "tournament", scopeId: T1, expiresAt: null },
    ];
    const match1Scorer: ScopedRoleAssignment[] = [
      { role: "scorer", scopeType: "match", scopeId: MATCH_1, expiresAt: null },
    ];

    // Match 1 belongs to T1 -> tournament_admin of T1 can finalize Match 1
    expect(
      isAssignmentAuthorized(
        t1Admin,
        "match.finalize",
        { scopeType: "match", scopeId: MATCH_1 },
        { matchTournamentId: T1 },
      ),
    ).toBe(true);

    // Match 2 belongs to T2 -> tournament_admin of T1 is denied
    expect(
      isAssignmentAuthorized(
        t1Admin,
        "match.finalize",
        { scopeType: "match", scopeId: MATCH_2 },
        { matchTournamentId: T2 },
      ),
    ).toBe(false);

    // Match 1 scorer cannot score Match 2
    expect(
      isAssignmentAuthorized(
        match1Scorer,
        "scoring.record",
        { scopeType: "match", scopeId: MATCH_1 },
        { matchTournamentId: T1 },
      ),
    ).toBe(true);
    expect(
      isAssignmentAuthorized(
        match1Scorer,
        "scoring.record",
        { scopeType: "match", scopeId: MATCH_2 },
        { matchTournamentId: T1 },
      ),
    ).toBe(false);
  });

  it("isolates team-scoped captain XI submissions to their own team", () => {
    const captainTeamA: ScopedRoleAssignment[] = [
      { role: "captain", scopeType: "team", scopeId: TEAM_A, expiresAt: null },
    ];

    expect(
      isAssignmentAuthorized(
        captainTeamA,
        "match.submit_xi",
        { scopeType: "match", scopeId: MATCH_1, teamId: TEAM_A },
        { matchTournamentId: T1, matchTeamIds: [TEAM_A, TEAM_B] },
      ),
    ).toBe(true);

    expect(
      isAssignmentAuthorized(
        captainTeamA,
        "match.submit_xi",
        { scopeType: "match", scopeId: MATCH_1, teamId: TEAM_B },
        { matchTournamentId: T1, matchTeamIds: [TEAM_A, TEAM_B] },
      ),
    ).toBe(false);
  });

  it("rejects expired role assignments and prevents privilege escalation", () => {
    const expiredScorer: ScopedRoleAssignment[] = [
      {
        role: "scorer",
        scopeType: "match",
        scopeId: MATCH_1,
        expiresAt: new Date(Date.now() - 60_000),
      },
    ];
    expect(
      isAssignmentAuthorized(expiredScorer, "scoring.record", {
        scopeType: "match",
        scopeId: MATCH_1,
      }),
    ).toBe(false);

    const t1Admin: ScopedRoleAssignment[] = [
      { role: "tournament_admin", scopeType: "tournament", scopeId: T1, expiresAt: null },
    ];
    expect(
      canActorManageTargetRole({
        actorAssignments: t1Admin,
        targetRole: "scorer",
        targetScope: { scopeType: "match", scopeId: MATCH_1 },
        context: { matchTournamentId: T1 },
      }),
    ).toBe(true);

    // Tournament admin cannot assign super_admin or roles in T2
    expect(
      canActorManageTargetRole({
        actorAssignments: t1Admin,
        targetRole: "super_admin",
        targetScope: { scopeType: "tournament", scopeId: T1 },
      }),
    ).toBe(false);
    expect(
      canActorManageTargetRole({
        actorAssignments: t1Admin,
        targetRole: "scorer",
        targetScope: { scopeType: "tournament", scopeId: T2 },
      }),
    ).toBe(false);
  });

  it("redirects unauthenticated dashboard requests in proxy.ts", () => {
    const unauthReq = new NextRequest("http://localhost:3000/dashboard?tab=roles");
    const res = proxy(unauthReq);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fdashboard%3Ftab%3Droles",
    );

    const aiRedirect = proxy(new NextRequest("http://localhost:3000/ai"));
    expect(aiRedirect.status).toBe(307);
    expect(aiRedirect.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fai");

    const withCookieReq = new NextRequest("http://localhost:3000/dashboard", {
      headers: { cookie: "better-auth.session_token=dummy-token" },
    });
    const allowed = proxy(withCookieReq);
    expect(allowed.status).toBe(200);
  });
});
