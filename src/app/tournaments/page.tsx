import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { getDb } from "@/lib/db";
import { tournaments } from "@/lib/db/schema";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function TournamentsAdminListPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/tournaments");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(tournaments)
    .orderBy(desc(tournaments.createdAt));

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="tournament"
      title="All Tournaments"
      subtitle="Inspect all competitions (including draft and archived) and open their operator overview."
      actions={
        <Link
          href="/tournaments/manage"
          className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Manage &amp; Create
        </Link>
      }
    >
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {rows.map((t) => (
          <div
            key={t.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold text-[#2563EB]">
                  {t.format} • {t.season}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                    t.status === "active"
                      ? "bg-[#DCFCE7] text-[#16A34A]"
                      : t.status === "archived"
                        ? "bg-slate-200 text-slate-600"
                        : "bg-[#FEF3C7] text-[#D97706]"
                  }`}
                >
                  {t.status}
                </span>
              </div>
              <h2 className="mt-2.5 text-base font-bold text-[#0F172A]">{t.name}</h2>
              <p className="mt-1 text-xs text-slate-500">Slug: {t.slug}</p>
            </div>

            <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
              <Link
                href={`/tournaments/${t.id}`}
                className="flex-1 rounded-lg bg-[#F8FAFC] py-2 text-center text-xs font-semibold text-[#0F172A] ring-1 ring-slate-200 hover:bg-slate-100"
              >
                Open Overview →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
