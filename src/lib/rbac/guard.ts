import {
  roleHasPermission,
  type AppRole,
  type PermissionKey,
  type RoleScopeType,
} from "./permissions";

export interface ScopedRoleAssignment {
  id?: string;
  role: AppRole;
  scopeType: RoleScopeType;
  scopeId: string | null;
  expiresAt: Date | null;
}

export interface TargetScope {
  scopeType: RoleScopeType;
  scopeId?: string | null;
  teamId?: string | null;
}

export interface ScopeHierarchyContext {
  matchTournamentId?: string | null;
  matchTeamIds?: readonly string[];
  teamTournamentIds?: readonly string[];
  now?: Date;
}

export function isAssignmentActive(
  assignment: Pick<ScopedRoleAssignment, "expiresAt">,
  now: Date = new Date(),
): boolean {
  if (!assignment.expiresAt) return true;
  return assignment.expiresAt.getTime() > now.getTime();
}

export function assignmentMatchesScope(
  assignment: ScopedRoleAssignment,
  target: TargetScope,
  context: ScopeHierarchyContext = {},
): boolean {
  if (!isAssignmentActive(assignment, context.now)) {
    return false;
  }

  // Platform-wide global assignment satisfies any scope
  if (assignment.scopeType === "global") {
    return true;
  }

  if (target.scopeType === "global") {
    return false;
  }

  if (target.scopeType === "tournament") {
    if (!target.scopeId) return false;
    return (
      assignment.scopeType === "tournament" && assignment.scopeId === target.scopeId
    );
  }

  if (target.scopeType === "team") {
    if (!target.scopeId) return false;
    if (assignment.scopeType === "team" && assignment.scopeId === target.scopeId) {
      return true;
    }
    if (
      assignment.scopeType === "tournament" &&
      assignment.scopeId &&
      context.teamTournamentIds?.includes(assignment.scopeId)
    ) {
      return true;
    }
    return false;
  }

  if (target.scopeType === "match") {
    if (!target.scopeId) return false;
    if (assignment.scopeType === "match" && assignment.scopeId === target.scopeId) {
      return true;
    }
    if (
      assignment.scopeType === "tournament" &&
      assignment.scopeId &&
      context.matchTournamentId === assignment.scopeId
    ) {
      return true;
    }
    if (
      assignment.scopeType === "team" &&
      assignment.scopeId &&
      target.teamId &&
      assignment.scopeId === target.teamId &&
      Boolean(context.matchTeamIds?.includes(target.teamId))
    ) {
      return true;
    }
    return false;
  }

  return false;
}

export function isAssignmentAuthorized(
  assignments: readonly ScopedRoleAssignment[],
  permission: PermissionKey,
  target: TargetScope,
  context: ScopeHierarchyContext = {},
): boolean {
  return assignments.some(
    (assignment) =>
      roleHasPermission(assignment.role, permission) &&
      assignmentMatchesScope(assignment, target, context),
  );
}

export function canActorManageTargetRole(params: {
  actorAssignments: readonly ScopedRoleAssignment[];
  targetRole: AppRole;
  targetScope: TargetScope;
  context?: ScopeHierarchyContext;
}): boolean {
  const { actorAssignments, targetRole, targetScope, context = {} } = params;
  const activeAssignments = actorAssignments.filter((a) =>
    isAssignmentActive(a, context.now),
  );

  // Only global super_admin may grant or revoke super_admin or global roles
  if (targetRole === "super_admin" || targetScope.scopeType === "global") {
    return activeAssignments.some(
      (a) => a.role === "super_admin" && a.scopeType === "global",
    );
  }

  // Otherwise actor must hold role.assign within the target scope
  return isAssignmentAuthorized(activeAssignments, "role.assign", targetScope, context);
}
