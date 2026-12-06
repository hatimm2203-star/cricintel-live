import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { Radio, ArrowRight } from "lucide-react";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { getDb } from "@/lib/db";
import { matches, teams, tournaments } from "@/lib/db/schema";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function ScorerMatchPickerPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/scorer");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const db = getDb();
  const [matchRows, teamRows, tournamentRows] = await Promise.all([
    db.select().from(matches).orderBy(desc(matches.updatedAt)).limit(30),
    db.select({ id: teams.id, name: teams.name, shortCode: teams.shortCode }).from(teams),
    db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments),
  ]);

  const teamMap = new Map(teamRows.map((t) => [t.id, t]));
  const tournamentMap = new Map(tournamentRows.map((t) => [t.id, t.name]));

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="live-control"
      title="Live Match Control — Select Fixture"
      subtitle="Choose any live or scheduled match to open the ball-by-ball scorer pad, shot zones, no-ball basis AI commentary, and YouTube Live control."
    >
      <div className="grid gap-4 md:grid-cols-2">
        {matchRows.map((match) => {
          const home = teamMap.get(match.homeTeamId);
          const away = teamMap.get(match.awayTeamId);
          const isLive = match.status === "live" || match.status === "toss";
          return (
            <div
              key={match.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    {tournamentMap.get(match.tournamentId) ?? "Tournament"} • Match #{match.matchNumber}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      isLive
                        ? "bg-[#FEE2E2] text-[#DC2626]"
                        : match.status === "completed"
                          ? "bg-[#DCFCE7] text-[#16A34A]"
                          : "bg-[#FEF3C7] text-[#D97706]"
                    }`}
                  >
                    {match.status}
                  </span>
                </div>

                <div className="mt-2 text-lg font-bold text-[#0F172A]">
                  {home?.name ?? "Home"} ({home?.shortCode ?? "H"}) vs{" "}
                  {away?.name ?? "Away"} ({away?.shortCode ?? "A"})
                </div>
                <div className="mt-1 text-xs text-slate-500">{match.venue}</div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <Link
                  href={`/scorer/${match.id}`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Radio className="h-3.5 w-3.5" />
                  Open Live Control
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href={`/matches/${match.id}/setup`}
                  className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
                >
                  Playing XI
                </Link>
              </div>
            </div>
          );
        })}

        {matchRows.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-8 text-center md:col-span-2">
            <p className="text-sm font-semibold text-[#0F172A]">No matches found</p>
            <p className="mt-1 text-xs text-slate-500">
              Schedule a fixture in Tournament Management or Matches first.
            </p>
            <Link
              href="/matches"
              className="mt-4 inline-block rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white"
            >
              Go to Matches →
            </Link>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
