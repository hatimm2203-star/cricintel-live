import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { Download, FileText } from "lucide-react";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { getDb } from "@/lib/db";
import { auditLogs, tournaments, users } from "@/lib/db/schema";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import {
  getServerSessionContext,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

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
      <OperatorAccessDenied
        email={ctx.user.email}
        reason="Audit trails and backup exports require Super Admin, Tournament Admin, or Match Referee permissions."
      />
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
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="administration"
      title="Audit Log & Logical Backups"
      subtitle="Immutable security/scoring audit events and credential-free JSON archive exports."
      actions={
        <>
          <Link
            href="/admin"
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            ← Admin Hub
          </Link>
          <a
            href={backupHref}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-green-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download Backup Archive
          </a>
        </>
      }
    >
      <div className="space-y-5">
        {isGlobalAudit && tournamentRows.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {tournamentRows.map((t) => (
              <a
                key={t.id}
                href={`/api/admin/backups?tournamentId=${t.id}`}
                className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#2563EB]"
              >
                Export {t.name}
              </a>
            ))}
          </div>
        ) : null}

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F8FAFC] text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Actor</th>
                <th className="px-4 py-3 font-semibold">Resource</th>
                <th className="px-4 py-3 text-right font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3 font-semibold text-[#2563EB]">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" />
                      {row.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#0F172A]">{row.actorName ?? "System"}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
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
      </div>
    </AdminShell>
  );
}
