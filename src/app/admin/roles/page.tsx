import Link from "next/link";
import { redirect } from "next/navigation";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { getDb } from "@/lib/db";
import { tournaments, users } from "@/lib/db/schema";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import {
  getServerSessionContext,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
  listScopedRoleAssignments,
  type SessionContext,
} from "@/lib/rbac/server";
import {
  RoleManagementClient,
  type RoleAssignmentRow,
} from "@/components/admin/RoleManagementClient";

export const dynamic = "force-dynamic";

function pickManageableScope(ctx: SessionContext): {
  isSuperAdmin: boolean;
  tournamentId: string | null;
} {
  const isSuperAdmin = ctx.assignments.some(
    (a) => a.role === "super_admin" && a.scopeType === "global",
  );
  if (isSuperAdmin) {
    return { isSuperAdmin: true, tournamentId: null };
  }
  const tournamentAdmin = ctx.assignments.find(
    (a) =>
      a.scopeType === "tournament" &&
      a.scopeId &&
      ROLE_PERMISSIONS[a.role].includes("role.assign"),
  );
  return {
    isSuperAdmin: false,
    tournamentId: tournamentAdmin?.scopeId ?? null,
  };
}

export default async function AdminRolesPage({
  searchParams,
}: {
  searchParams: Promise<{ userId?: string }>;
}) {
  const { userId: initialUserId } = await searchParams;
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/admin/roles");
  }

  const scope = pickManageableScope(ctx);
  if (!scope.isSuperAdmin && !scope.tournamentId) {
    return (
      <OperatorAccessDenied
        email={ctx.user.email}
        reason="Your active roles do not permit role administration."
      />
    );
  }

  const db = getDb();
  const [tournamentList, userList] = await Promise.all([
    db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments),
    scope.isSuperAdmin
      ? db
          .select({ id: users.id, name: users.name, email: users.email })
          .from(users)
          .limit(200)
      : Promise.resolve([]),
  ]);

  const initialRows = await listScopedRoleAssignments({
    actor: ctx,
    scopeType: scope.isSuperAdmin ? "global" : "tournament",
    scopeId: scope.tournamentId,
  });

  const mapped: RoleAssignmentRow[] = initialRows.map((r) => ({
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    userEmail: r.userEmail,
    role: r.role,
    scopeType: r.scopeType,
    scopeId: r.scopeId,
  }));

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="administration"
      title="Scoped Role Administration"
      subtitle="Grant or revoke global, tournament, team, and match permissions with immutable audit logging."
      actions={
        <Link
          href="/admin"
          className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
        >
          ← Admin Hub
        </Link>
      }
    >
      <RoleManagementClient
        initialAssignments={mapped}
        tournaments={tournamentList}
        users={userList}
        initialTargetUserId={initialUserId ?? ""}
        isSuperAdmin={scope.isSuperAdmin}
      />
    </AdminShell>
  );
}
