import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ShieldAlert, Download, FileText } from "lucide-react";
import { getDb } from "@/lib/db";
import { auditLogs, tournaments, users } from "@/lib/db/schema";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import { getServerSessionContext } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/admin/audit");
  }

  const isGlobalAudit = ctx.assignments.some(
    (a) =>
      a.scopeType === "global" &&
      (ROLE_PERMISSIONS[a.role].includes("*") ||
        ROLE_PERMISSIONS[a.role].includes("audit.read")),
  );
  const scopedTournament = ctx.assignments.find(
    (a) =>
      a.scopeType === "tournament" &&
      a.scopeId &&
      ROLE_PERMISSIONS[a.role].includes("audit.read"),
  );

  if (!isGlobalAudit && !scopedTournament?.scopeId) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
        <div className="rounded-2xl border border-rose-500/30 bg-slate-900 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="mt-4 text-xl font-bold text-white">403 — Audit Access Required</h1>
          <p className="mt-2 text-xs text-slate-400">
            Audit trails and backup exports require Super Admin, Tournament Admin, or Match
            Referee permissions.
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
  const [logs, tournamentRows] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        resourceType: auditLogs.resourceType,
        resourceId: auditLogs.resourceId,
        createdAt: auditLogs.createdAt,
        actorName: users.name,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50),
    db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments),
  ]);

  const backupHref = isGlobalAudit
    ? "/api/admin/backups"
    : `/api/admin/backups?tournamentId=${scopedTournament!.scopeId}`;

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-12">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <Link
            href="/dashboard"
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            ← Back to Dashboard
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-white">
            Platform Audit Log & Logical Backups
          </h1>
          <p className="text-xs text-slate-400">
            Immutable security/scoring audit events and credential-free JSON archive exports.
          </p>
        </div>

        <a
          href={backupHref}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
        >
          <Download className="h-3.5 w-3.5" />
          Download Backup Archive
        </a>
      </header>

      {isGlobalAudit && tournamentRows.length > 0 ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {tournamentRows.map((t) => (
            <a
              key={t.id}
              href={`/api/admin/backups?tournamentId=${t.id}`}
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:border-emerald-500/50"
            >
              Export {t.name}
            </a>
          ))}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
            <tr>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3 text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {logs.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3 font-medium text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    {row.action}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-200">{row.actorName ?? "System"}</td>
                <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                  {row.resourceType}:{row.resourceId ?? "-"}
                </td>
                <td className="px-4 py-3 text-right text-slate-500">
                  {row.createdAt.toISOString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
