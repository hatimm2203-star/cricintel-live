import Link from "next/link";
import { redirect } from "next/navigation";
import { Shield, Lock, Trophy } from "lucide-react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { NotificationPrefsClient } from "@/components/notifications/NotificationPrefsClient";
import { getDb } from "@/lib/db";
import { notificationPreferences } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getServerSessionContext } from "@/lib/rbac/server";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/dashboard");
  }

  const canManageRoles = ctx.assignments.some(
    (a) =>
      ROLE_PERMISSIONS[a.role].includes("*") ||
      ROLE_PERMISSIONS[a.role].includes("role.assign"),
  );

  const db = getDb();
  const [prefRow] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, ctx.user.id))
    .limit(1);

  const initialPrefs = {
    matchStart: prefRow?.matchStart ?? true,
    wicketAlerts: prefRow?.wicketAlerts ?? true,
    milestones: prefRow?.milestones ?? true,
    officialUpdates: prefRow?.officialUpdates ?? true,
  };

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <Link href="/" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
            ← CricIntel Live
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-white">Operator & Member Dashboard</h1>
          <p className="text-xs text-slate-400">
            Signed in as <span className="text-slate-200">{ctx.user.name}</span> ({ctx.user.email})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/tournaments"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
          >
            <Trophy className="h-3.5 w-3.5 text-emerald-400" />
            Tournaments
          </Link>
          <Link
            href="/tournaments/manage"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
          >
            Operations Console
          </Link>
          {canManageRoles ? (
            <>
              <Link
                href="/admin"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                <Shield className="h-3.5 w-3.5" />
                Admin Hub
              </Link>
              <Link
                href="/admin/roles"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                Role Management
              </Link>
              <Link
                href="/admin/audit"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                Audit & Backups
              </Link>
            </>
          ) : null}
          <SignOutButton />
        </div>
      </header>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Your Active Scoped Roles
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {ctx.assignments.map((assignment, idx) => (
            <div
              key={assignment.id ?? `${assignment.role}-${idx}`}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                  {assignment.role}
                </span>
                <span className="text-xs text-slate-400">
                  Scope: <strong className="text-slate-200">{assignment.scopeType}</strong>
                </span>
              </div>
              {assignment.scopeId ? (
                <p className="mt-2 truncate font-mono text-[11px] text-slate-500">
                  Target ID: {assignment.scopeId}
                </p>
              ) : null}
              <p className="mt-3 text-xs text-slate-400">
                Permissions: {ROLE_PERMISSIONS[assignment.role].join(", ")}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Lock className="h-4 w-4 text-emerald-400" />
            Server-Enforced Security
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Route middleware checks your Better Auth session cookie, and every page and API
            verifies active database identity and scoped RBAC before returning data.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Trophy className="h-4 w-4 text-emerald-400" />
            Upcoming Operations Modules
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Tournament administration, team media uploads, and offline-resilient ball-by-ball
            scoring plug directly into these scoped roles in Phases 4–6.
          </p>
        </div>
        <NotificationPrefsClient initialPrefs={initialPrefs} />
      </section>
    </main>
  );
}
