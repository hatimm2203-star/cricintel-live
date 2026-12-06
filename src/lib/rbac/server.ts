import { cache } from "react";
import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { getAuth } from "../auth";
import { getDb } from "../db";
import {
  auditLogs,
  matches,
  sessions,
  tournamentTeams,
  userRoleAssignments,
  users,
} from "../db/schema";
import type { AppRole, PermissionKey, RoleScopeType } from "./permissions";
import {
  canActorManageTargetRole,
  isAssignmentActive,
  isAssignmentAuthorized,
  type ScopeHierarchyContext,
  type ScopedRoleAssignment,
  type TargetScope,
} from "./guard";

export class AuthGuardError extends Error {
  readonly status: 401 | 403 | 400 | 404;

  constructor(status: 401 | 403 | 400 | 404, message: string) {
    super(message);
    this.status = status;
  }
}

export interface SanitizedUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  isActive: boolean;
}

export interface SessionContext {
  user: SanitizedUser;
  assignments: ScopedRoleAssignment[];
}

export const DEFAULT_SUPER_ADMIN_EMAILS = ["hatimm2203@gmail.com"] as const;

export function getConfiguredSuperAdminEmails(): string[] {
  const emails = new Set<string>(DEFAULT_SUPER_ADMIN_EMAILS);
  const rawExtra = process.env.SUPER_ADMIN_EMAILS?.trim();
  if (rawExtra) {
    for (const part of rawExtra.split(",")) {
      const normalized = part.trim().toLowerCase();
      if (normalized) emails.add(normalized);
    }
  }
  return Array.from(emails);
}

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getConfiguredSuperAdminEmails().includes(email.trim().toLowerCase());
}

export function isGlobalSuperAdmin(assignments: readonly ScopedRoleAssignment[]): boolean {
  const now = new Date();
  return assignments.some(
    (a) => a.role === "super_admin" && a.scopeType === "global" && isAssignmentActive(a, now),
  );
}

const OPERATOR_ROLES = new Set<AppRole>([
  "super_admin",
  "tournament_admin",
  "scorer",
  "umpire",
  "match_referee",
  "team_manager",
  "captain",
  "coach_analyst",
]);

export function hasAnyOperatorAccess(assignments: readonly ScopedRoleAssignment[]): boolean {
  const now = new Date();
  return assignments.some(
    (a) => isAssignmentActive(a, now) && OPERATOR_ROLES.has(a.role),
  );
}

export function isSimpleTournamentMode(): boolean {
  return process.env.SIMPLE_TOURNAMENT_MODE?.trim().toLowerCase() === "true";
}

type RawRoleAssignmentRow = {
  id: string;
  role: AppRole;
  scopeType: RoleScopeType;
  scopeId: string | null;
  expiresAt: Date | null;
};

function normalizeActiveAssignments(
  rows: RawRoleAssignmentRow[],
  resolvedEmail: string | null | undefined,
): ScopedRoleAssignment[] {
  const now = new Date();
  const active: ScopedRoleAssignment[] = rows.filter((row) => isAssignmentActive(row, now));

  if (
    isSuperAdminEmail(resolvedEmail) &&
    !active.some((a) => a.role === "super_admin" && a.scopeType === "global")
  ) {
    active.unshift({
      id: "super-admin-root",
      role: "super_admin",
      scopeType: "global",
      scopeId: null,
      expiresAt: null,
    });
  }

  if (isSimpleTournamentMode()) {
    const simpleRoles: AppRole[] = [
      "tournament_admin",
      "scorer",
      "umpire",
      "match_referee",
      "team_manager",
      "captain",
      "coach_analyst",
    ];
    for (const simpleRole of simpleRoles) {
      if (!active.some((a) => a.role === simpleRole && a.scopeType === "global")) {
        active.push({
          id: `simple-mode-${simpleRole}`,
          role: simpleRole,
          scopeType: "global",
          scopeId: null,
          expiresAt: null,
        });
      }
    }
  }

  // Every active authenticated user always retains baseline global viewer read rights
  if (!active.some((a) => a.role === "viewer" && a.scopeType === "global")) {
    active.push({
      id: "implicit-viewer",
      role: "viewer",
      scopeType: "global",
      scopeId: null,
      expiresAt: null,
    });
  }

  return active;
}

export async function loadActiveAssignmentsForUser(
  userId: string,
  userEmail?: string | null,
): Promise<ScopedRoleAssignment[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: userRoleAssignments.id,
      role: userRoleAssignments.role,
      scopeType: userRoleAssignments.scopeType,
      scopeId: userRoleAssignments.scopeId,
      expiresAt: userRoleAssignments.expiresAt,
    })
    .from(userRoleAssignments)
    .where(eq(userRoleAssignments.userId, userId));

  let resolvedEmail = userEmail;
  if (resolvedEmail === undefined) {
    const [userRow] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    resolvedEmail = userRow?.email ?? null;
  }

  return normalizeActiveAssignments(rows, resolvedEmail);
}

async function resolveSessionContextFromHeaders(
  hdrs: Headers,
): Promise<SessionContext | null> {
  // Fast cookie pre-check avoids waking Neon compute for anonymous requests
  if (!getSessionCookie(new NextRequest("http://localhost", { headers: hdrs }))) {
    return null;
  }

  const sessionData = await getAuth().api.getSession({ headers: hdrs });
  if (!sessionData?.user?.id || !sessionData?.session?.id) {
    return null;
  }

  const db = getDb();
  const now = new Date();
  const [[activeSessionUser], roleRows] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        image: users.image,
        isActive: users.isActive,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.id, sessionData.session.id),
          eq(users.id, sessionData.user.id),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1),
    db
      .select({
        id: userRoleAssignments.id,
        role: userRoleAssignments.role,
        scopeType: userRoleAssignments.scopeType,
        scopeId: userRoleAssignments.scopeId,
        expiresAt: userRoleAssignments.expiresAt,
      })
      .from(userRoleAssignments)
      .where(eq(userRoleAssignments.userId, sessionData.user.id)),
  ]);

  const isRootSuperAdmin = isSuperAdminEmail(activeSessionUser?.email);
  if (!activeSessionUser || (!activeSessionUser.isActive && !isRootSuperAdmin)) {
    return null;
  }

  const normalizedUser = isRootSuperAdmin
    ? { ...activeSessionUser, isActive: true }
    : activeSessionUser;
  const assignments = normalizeActiveAssignments(roleRows, normalizedUser.email);
  return { user: normalizedUser, assignments };
}

const getCachedDefaultSessionContext = cache(async () => {
  const hdrs = await headers();
  return resolveSessionContextFromHeaders(hdrs);
});

export async function getServerSessionContext(
  requestHeaders?: Headers,
): Promise<SessionContext | null> {
  if (!requestHeaders) {
    return getCachedDefaultSessionContext();
  }
  return resolveSessionContextFromHeaders(requestHeaders);
}

export async function requireAuthSession(
  requestHeaders?: Headers,
): Promise<SessionContext> {
  const ctx = await getServerSessionContext(requestHeaders);
  if (!ctx) {
    throw new AuthGuardError(401, "Authentication required");
  }
  return ctx;
}

export async function resolveScopeHierarchy(
  target: TargetScope,
): Promise<ScopeHierarchyContext> {
  const db = getDb();

  if (target.scopeType === "match" && target.scopeId) {
    const [matchRow] = await db
      .select({
        tournamentId: matches.tournamentId,
        homeTeamId: matches.homeTeamId,
        awayTeamId: matches.awayTeamId,
      })
      .from(matches)
      .where(eq(matches.id, target.scopeId))
      .limit(1);

    if (!matchRow) {
      throw new AuthGuardError(404, "Match not found");
    }

    return {
      matchTournamentId: matchRow.tournamentId,
      matchTeamIds: [matchRow.homeTeamId, matchRow.awayTeamId],
    };
  }

  if (target.scopeType === "team" && target.scopeId) {
    const enrollments = await db
      .select({ tournamentId: tournamentTeams.tournamentId })
      .from(tournamentTeams)
      .where(eq(tournamentTeams.teamId, target.scopeId));

    return {
      teamTournamentIds: enrollments.map((row) => row.tournamentId),
    };
  }

  return {};
}

export async function requireScopedPermission(
  permission: PermissionKey,
  target: TargetScope,
  requestHeaders?: Headers,
): Promise<SessionContext> {
  const ctx = await requireAuthSession(requestHeaders);
  const hierarchy = await resolveScopeHierarchy(target);

  if (!isAssignmentAuthorized(ctx.assignments, permission, target, hierarchy)) {
    throw new AuthGuardError(
      403,
      `Forbidden: missing ${permission} permission for ${target.scopeType} scope`,
    );
  }

  return ctx;
}

export async function requireAnyScopedPermission(
  permissions: readonly PermissionKey[],
  target: TargetScope,
  requestHeaders?: Headers,
): Promise<SessionContext> {
  const ctx = await requireAuthSession(requestHeaders);
  const hierarchy = await resolveScopeHierarchy(target);

  const authorized = permissions.some((permission) =>
    isAssignmentAuthorized(ctx.assignments, permission, target, hierarchy),
  );
  if (!authorized) {
    throw new AuthGuardError(403, `Forbidden for ${target.scopeType} scope`);
  }

  return ctx;
}

export async function assignScopedRole(params: {
  actor: SessionContext;
  targetUserId: string;
  role: AppRole;
  scopeType: RoleScopeType;
  scopeId?: string | null;
  expiresAt?: Date | null;
  ipAddress?: string | null;
}) {
  const scopeId = params.scopeType === "global" ? null : (params.scopeId ?? null);
  if (params.scopeType !== "global" && !scopeId) {
    throw new AuthGuardError(400, `scopeId is required for ${params.scopeType} scope`);
  }

  const targetScope: TargetScope = { scopeType: params.scopeType, scopeId };
  const hierarchy = await resolveScopeHierarchy(targetScope);

  if (
    !canActorManageTargetRole({
      actorAssignments: params.actor.assignments,
      targetRole: params.role,
      targetScope,
      context: hierarchy,
    })
  ) {
    throw new AuthGuardError(403, "Forbidden: cannot assign role outside your authority");
  }

  const db = getDb();
  const [targetUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, params.targetUserId))
    .limit(1);

  if (!targetUser) {
    throw new AuthGuardError(404, "Target user not found");
  }

  const [assignment] = await db
    .insert(userRoleAssignments)
    .values({
      userId: params.targetUserId,
      role: params.role,
      scopeType: params.scopeType,
      scopeId,
      assignedBy: params.actor.user.id,
      expiresAt: params.expiresAt ?? null,
    })
    .onConflictDoNothing()
    .returning();

  await db.insert(auditLogs).values({
    actorUserId: params.actor.user.id,
    action: "rbac.role_assigned",
    resourceType: "user_role_assignment",
    resourceId: assignment?.id ?? `${params.targetUserId}:${params.role}`,
    metadataJson: {
      targetUserId: params.targetUserId,
      role: params.role,
      scopeType: params.scopeType,
      scopeId,
    },
    ipAddress: params.ipAddress ?? null,
  });

  return assignment ?? null;
}

export async function revokeScopedRole(params: {
  actor: SessionContext;
  assignmentId: string;
  ipAddress?: string | null;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(userRoleAssignments)
    .where(eq(userRoleAssignments.id, params.assignmentId))
    .limit(1);

  if (!existing) {
    throw new AuthGuardError(404, "Role assignment not found");
  }

  if (existing.role === "super_admin" && existing.scopeType === "global") {
    const [targetUser] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, existing.userId))
      .limit(1);
    if (isSuperAdminEmail(targetUser?.email)) {
      throw new AuthGuardError(
        403,
        "Forbidden: protected root super_admin assignment cannot be revoked",
      );
    }
  }

  const targetScope: TargetScope = {
    scopeType: existing.scopeType,
    scopeId: existing.scopeId,
  };
  const hierarchy = await resolveScopeHierarchy(targetScope);

  if (
    !canActorManageTargetRole({
      actorAssignments: params.actor.assignments,
      targetRole: existing.role,
      targetScope,
      context: hierarchy,
    })
  ) {
    throw new AuthGuardError(403, "Forbidden: cannot revoke role outside your authority");
  }

  await db
    .delete(userRoleAssignments)
    .where(eq(userRoleAssignments.id, params.assignmentId));

  await db.insert(auditLogs).values({
    actorUserId: params.actor.user.id,
    action: "rbac.role_revoked",
    resourceType: "user_role_assignment",
    resourceId: existing.id,
    metadataJson: {
      targetUserId: existing.userId,
      role: existing.role,
      scopeType: existing.scopeType,
      scopeId: existing.scopeId,
    },
    ipAddress: params.ipAddress ?? null,
  });
}

export async function listScopedRoleAssignments(params: {
  actor: SessionContext;
  scopeType: RoleScopeType;
  scopeId?: string | null;
}) {
  const scopeId = params.scopeType === "global" ? null : (params.scopeId ?? null);
  const target: TargetScope = { scopeType: params.scopeType, scopeId };
  const hierarchy = await resolveScopeHierarchy(target);

  const allowed =
    isAssignmentAuthorized(params.actor.assignments, "role.assign", target, hierarchy) ||
    isAssignmentAuthorized(params.actor.assignments, "audit.read", target, hierarchy);

  if (!allowed) {
    throw new AuthGuardError(403, "Forbidden: cannot view role assignments for this scope");
  }

  const db = getDb();

  if (params.scopeType === "global") {
    return db
      .select({
        id: userRoleAssignments.id,
        userId: userRoleAssignments.userId,
        userName: users.name,
        userEmail: users.email,
        role: userRoleAssignments.role,
        scopeType: userRoleAssignments.scopeType,
        scopeId: userRoleAssignments.scopeId,
        expiresAt: userRoleAssignments.expiresAt,
        createdAt: userRoleAssignments.createdAt,
      })
      .from(userRoleAssignments)
      .innerJoin(users, eq(userRoleAssignments.userId, users.id));
  }

  if (!scopeId) {
    throw new AuthGuardError(400, `scopeId is required for ${params.scopeType} scope`);
  }

  // Only return assignments belonging directly to the requested scope (and child matches if tournament)
  if (params.scopeType === "tournament") {
    const tournamentMatches = await db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.tournamentId, scopeId));
    const matchIds = tournamentMatches.map((m) => m.id);

    const condition =
      matchIds.length > 0
        ? or(
            and(
              eq(userRoleAssignments.scopeType, "tournament"),
              eq(userRoleAssignments.scopeId, scopeId),
            ),
            and(
              eq(userRoleAssignments.scopeType, "match"),
              inArray(userRoleAssignments.scopeId, matchIds),
            ),
          )
        : and(
            eq(userRoleAssignments.scopeType, "tournament"),
            eq(userRoleAssignments.scopeId, scopeId),
          );

    return db
      .select({
        id: userRoleAssignments.id,
        userId: userRoleAssignments.userId,
        userName: users.name,
        userEmail: users.email,
        role: userRoleAssignments.role,
        scopeType: userRoleAssignments.scopeType,
        scopeId: userRoleAssignments.scopeId,
        expiresAt: userRoleAssignments.expiresAt,
        createdAt: userRoleAssignments.createdAt,
      })
      .from(userRoleAssignments)
      .innerJoin(users, eq(userRoleAssignments.userId, users.id))
      .where(condition);
  }

  return db
    .select({
      id: userRoleAssignments.id,
      userId: userRoleAssignments.userId,
      userName: users.name,
      userEmail: users.email,
      role: userRoleAssignments.role,
      scopeType: userRoleAssignments.scopeType,
      scopeId: userRoleAssignments.scopeId,
      expiresAt: userRoleAssignments.expiresAt,
      createdAt: userRoleAssignments.createdAt,
    })
    .from(userRoleAssignments)
    .innerJoin(users, eq(userRoleAssignments.userId, users.id))
    .where(
      and(
        eq(userRoleAssignments.scopeType, params.scopeType),
        scopeId ? eq(userRoleAssignments.scopeId, scopeId) : isNull(userRoleAssignments.scopeId),
      ),
    );
}
