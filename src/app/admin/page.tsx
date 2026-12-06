import Link from "next/link";
import { redirect } from "next/navigation";
import { count, desc } from "drizzle-orm";
import { Download, FileText, Settings2, Shield, Trophy } from "lucide-react";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  AdminControlClient,
  type AdminUserRow,
} from "@/components/admin/AdminControlClient";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  matches,
  players,
  teams,
  tournaments,
  userRoleAssignments,
  users,
} from "@/lib/db/schema";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import {
  getServerSessionContext,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
  isSuperAdminEmail,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function AdminHubPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/admin");
  }

  const isSuperAdmin = isGlobalSuperAdmin(ctx.assignments);
  const canAccessAdmin = ctx.assignments.some((a) => {
    const perms = ROLE_PERMISSIONS[a.role];
    return (
      perms.includes("*") ||
      perms.includes("role.assign") ||
      perms.includes("audit.read") ||
      perms.includes("tournament.manage")
    );
  });

  if (!canAccessAdmin) {
    return (
      <OperatorAccessDenied
        email={ctx.user.email}
        reason="Platform administration requires Super Admin or Tournament Admin authority."
      />
    );
  }

  const db = getDb();
  const [
    [{ total: tournamentCount }],
    [{ total: teamCount }],
    [{ total: playerCount }],
    [{ total: matchCount }],
    [{ total: auditCount }],
    userRows,
    assignmentRows,
  ] = await Promise.all([
    db.select({ total: count() }).from(tournaments),
    db.select({ total: count() }).from(teams),
    db.select({ total: count() }).from(players),
    db.select({ total: count() }).from(matches),
    db.select({ total: count() }).from(auditLogs),
    isSuperAdmin
      ? db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            isActive: users.isActive,
            createdAt: users.createdAt,
          })
          .from(users)
          .orderBy(desc(users.createdAt))
          .limit(200)
      : Promise.resolve([]),
    isSuperAdmin
      ? db
          .select({
            userId: userRoleAssignments.userId,
            role: userRoleAssignments.role,
            scopeType: userRoleAssignments.scopeType,
          })
          .from(userRoleAssignments)
      : Promise.resolve([]),
  ]);

  const rolesByUser = new Map<string, string[]>();
  for (const r of assignmentRows) {
    const existing = rolesByUser.get(r.userId) ?? [];
    existing.push(`${r.role} (${r.scopeType})`);
    rolesByUser.set(r.userId, existing);
  }

  const mappedUsers: AdminUserRow[] = userRows.map((u) => {
    const rootSuper = isSuperAdminEmail(u.email);
    const roles = rolesByUser.get(u.id) ?? [];
    if (rootSuper && !roles.some((r) => r.startsWith("super_admin (global)"))) {
      roles.unshift("super_admin (global)");
    }
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      isActive: rootSuper ? true : u.isActive,
      isRootSuperAdmin: rootSuper,
      createdAt: u.createdAt.toISOString(),
      roles,
    };
  });

  const stats = [
    { label: "Tournaments", value: tournamentCount },
    { label: "Teams", value: teamCount },
    { label: "Players", value: playerCount },
    { label: "Matches", value: matchCount },
    { label: "Audit Events", value: auditCount },
  ];

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isSuperAdmin}
      simpleMode={isSimpleTournamentMode()}
      activeKey="administration"
      title="Platform Administration"
      subtitle="Manage registered operator accounts, scoped RBAC roles, audit logs, and logical JSON backups."
      actions={
        <>
          <Link
            href="/admin/roles"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Shield className="h-3.5 w-3.5" />
            Role Management
          </Link>
          <Link
            href="/admin/audit"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
            Audit Logs
          </Link>
          {isSuperAdmin ? (
            <a
              href="/api/admin/backups"
              className="inline-flex items-center gap-1.5 rounded-lg border border-green-300 bg-[#DCFCE7] px-3.5 py-2 text-xs font-semibold text-[#16A34A] hover:bg-green-200"
            >
              <Download className="h-3.5 w-3.5" />
              Export Full Backup
            </a>
          ) : null}
          <Link
            href="/tournaments/manage"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Tournament Setup
          </Link>
        </>
      }
    >
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-5">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {stat.label}
              </div>
              <div className="mt-1 text-2xl font-bold text-[#0F172A]">{stat.value}</div>
            </div>
          ))}
        </section>

        {isSuperAdmin ? (
          <AdminControlClient initialUsers={mappedUsers} canManageUsers />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 text-xs text-slate-600">
            <Trophy className="mb-2 h-5 w-5 text-[#2563EB]" />
            Use Role Management, Audit Logs, or Tournament Setup above to manage your assigned tournament.
          </div>
        )}
      </div>
    </AdminShell>
  );
}
