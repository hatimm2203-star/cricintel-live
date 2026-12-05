import Link from "next/link";
import { redirect } from "next/navigation";
import { count, desc } from "drizzle-orm";
import {
  Download,
  FileText,
  Settings2,
  Shield,
  ShieldAlert,
  Trophy,
} from "lucide-react";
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
import {
  AdminControlClient,
  type AdminUserRow,
} from "@/components/admin/AdminControlClient";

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
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
        <div className="rounded-2xl border border-rose-500/30 bg-slate-900 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="mt-4 text-xl font-bold text-white">403 — Admin Access Required</h1>
          <p className="mt-2 text-xs text-slate-400">
            Platform administration requires Super Admin or Tournament Admin authority.
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-block rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
          >
            Return to Dashboard
          </Link>
        </div>
      </main>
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
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <Link href="/" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
            ← CricIntel Live Hub
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-white">
            Admin Command Center
          </h1>
          <p className="text-xs text-slate-400">
            Signed in as <span className="text-slate-200">{ctx.user.email}</span> • Mode:{" "}
            <span className="text-emerald-300">
              {isSimpleTournamentMode() ? "Quick Tournament Mode" : "Strict Scoped RBAC"}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/tournaments/manage"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Tournament Setup
          </Link>
          <Link
            href="/admin/roles"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Shield className="h-3.5 w-3.5 text-emerald-400" />
            Role Management
          </Link>
          <Link
            href="/admin/audit"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <FileText className="h-3.5 w-3.5 text-emerald-400" />
            Audit & Backups
          </Link>
          {isSuperAdmin ? (
            <a
              href="/api/admin/backups"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              Export Backup
            </a>
          ) : null}
          <Link
            href="/tournaments"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Trophy className="h-3.5 w-3.5 text-emerald-400" />
            All Tournaments
          </Link>
        </div>
      </header>

      <section className="mt-8 grid gap-4 sm:grid-cols-5">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
          >
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              {stat.label}
            </div>
            <div className="mt-1 text-2xl font-bold text-white">{stat.value}</div>
          </div>
        ))}
      </section>

      <div className="mt-8">
        {isSuperAdmin ? (
          <AdminControlClient initialUsers={mappedUsers} canManageUsers />
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-xs text-slate-300">
            Use the quick links above to manage tournament setups, scoped team/match roles,
            and tournament backup exports.
          </div>
        )}
      </div>
    </main>
  );
}
