import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getDb } from "@/lib/db";
import { tournaments, users } from "@/lib/db/schema";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import {
  getServerSessionContext,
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
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
        <div className="rounded-2xl border border-rose-500/30 bg-slate-900 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="mt-4 text-xl font-bold text-white">403 — Access Denied</h1>
          <p className="mt-2 text-xs text-slate-400">
            Your active roles do not permit role administration. Access is enforced on the
            server.
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-block rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
          >
            Return to dashboard
          </Link>
        </div>
      </main>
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
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-12">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <Link
            href="/dashboard"
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            ← Back to dashboard
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-white">Scoped Role Administration</h1>
          <p className="text-xs text-slate-400">
            Manage global, tournament, team, and match permissions with immutable audit logging.
          </p>
        </div>
      </div>

      <RoleManagementClient
        initialAssignments={mapped}
        tournaments={tournamentList}
        users={userList}
        initialTargetUserId={initialUserId ?? ""}
        isSuperAdmin={scope.isSuperAdmin}
      />
    </main>
  );
}
