import Link from "next/link";
import { redirect } from "next/navigation";
import { count, desc, eq, inArray } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { getDb } from "@/lib/db";
import {
  innings,
  matches,
  mediaAssets,
  teamSquadMembers,
  teams,
  tournaments,
} from "@/lib/db/schema";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/dashboard");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const db = getDb();
  const [tournamentRows, matchRows, teamRows] = await Promise.all([
    db.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(5),
    db.select().from(matches).orderBy(desc(matches.updatedAt)).limit(6),
    db
      .select({
        id: teams.id,
        name: teams.name,
        shortCode: teams.shortCode,
        primaryColor: teams.primaryColor,
        logoUrl: mediaAssets.blobUrl,
      })
      .from(teams)
      .leftJoin(mediaAssets, eq(teams.logoAssetId, mediaAssets.id))
      .orderBy(teams.name),
  ]);

  const activeTournament =
    tournamentRows.find((t) => t.status === "active") ?? tournamentRows[0] ?? null;

  const liveOrFeaturedMatch =
    matchRows.find(
      (m) => m.status === "live" || m.status === "toss" || m.status === "innings_break",
    ) ??
    matchRows[0] ??
    null;

  const [squadCountsRows, featuredInnings] = await Promise.all([
    activeTournament
      ? db
          .select({
            teamId: teamSquadMembers.teamId,
            total: count(),
          })
          .from(teamSquadMembers)
          .where(eq(teamSquadMembers.tournamentId, activeTournament.id))
          .groupBy(teamSquadMembers.teamId)
      : Promise.resolve([]),
    liveOrFeaturedMatch
      ? db
          .select()
          .from(innings)
          .where(inArray(innings.matchId, [liveOrFeaturedMatch.id]))
      : Promise.resolve([]),
  ]);

  const squadCountByTeam = new Map(squadCountsRows.map((r) => [r.teamId, r.total]));
  const teamMap = new Map(teamRows.map((t) => [t.id, t]));

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="dashboard"
      title={activeTournament ? activeTournament.name : "Tournament Operations"}
      subtitle={
        activeTournament
          ? `${activeTournament.format} • Season ${activeTournament.season} • ${teamRows.length} Teams`
          : "Import teams from auction data or create a tournament to begin."
      }
      actions={
        <>
          <Link
            href="/matches"
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            + Schedule Match
          </Link>
          <Link
            href={liveOrFeaturedMatch ? `/scorer/${liveOrFeaturedMatch.id}` : "/scorer"}
            className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Open Live Control →
          </Link>
        </>
      }
    >
      <div className="space-y-6">
        {/* Featured Match Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          {liveOrFeaturedMatch ? (
            (() => {
              const home = teamMap.get(liveOrFeaturedMatch.homeTeamId);
              const away = teamMap.get(liveOrFeaturedMatch.awayTeamId);
              const inn1 = featuredInnings.find((i) => i.inningsNumber === 1);
              const inn2 = featuredInnings.find((i) => i.inningsNumber === 2);
              const isLive =
                liveOrFeaturedMatch.status === "live" ||
                liveOrFeaturedMatch.status === "toss" ||
                liveOrFeaturedMatch.status === "innings_break";
              return (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isLive
                            ? "bg-[#FEE2E2] text-[#DC2626]"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {isLive ? "● LIVE" : liveOrFeaturedMatch.status.toUpperCase()} • Match #
                        {liveOrFeaturedMatch.matchNumber}
                      </span>
                      <span className="text-xs text-slate-500">
                        {liveOrFeaturedMatch.venue}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                      <div className="text-xs font-semibold text-slate-500">
                        {home?.name ?? "Home Team"} ({home?.shortCode ?? "HOME"})
                      </div>
                      <div className="mt-1 text-2xl font-bold text-[#0F172A]">
                        {inn1 && inn1.battingTeamId === liveOrFeaturedMatch.homeTeamId
                          ? `${inn1.totalRuns} / ${inn1.totalWickets}`
                          : inn2 && inn2.battingTeamId === liveOrFeaturedMatch.homeTeamId
                            ? `${inn2.totalRuns} / ${inn2.totalWickets}`
                            : "Ready"}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#2563EB]/30 bg-[#EFF6FF]/60 p-4">
                      <div className="text-xs font-semibold text-[#2563EB]">
                        {away?.name ?? "Away Team"} ({away?.shortCode ?? "AWAY"})
                      </div>
                      <div className="mt-1 text-2xl font-bold text-[#0F172A]">
                        {inn1 && inn1.battingTeamId === liveOrFeaturedMatch.awayTeamId
                          ? `${inn1.totalRuns} / ${inn1.totalWickets}`
                          : inn2 && inn2.battingTeamId === liveOrFeaturedMatch.awayTeamId
                            ? `${inn2.totalRuns} / ${inn2.totalWickets}`
                            : "Ready"}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <span className="text-xs text-slate-600">
                      {liveOrFeaturedMatch.resultSummary ??
                        "Open Live Match Control to score balls, record shot zones, and update scorecards."}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/ai?matchId=${liveOrFeaturedMatch.id}`}
                        className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
                      >
                        AI Assistant
                      </Link>
                      <Link
                        href={`/scorer/${liveOrFeaturedMatch.id}`}
                        className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Open Live Control →
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 py-4">
              <div>
                <p className="text-sm font-bold text-[#0F172A]">No matches scheduled yet</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Your auction teams and squads are ready. Schedule your opening fixture to start live scoring.
                </p>
              </div>
              <Link
                href="/matches"
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                + Schedule Match
              </Link>
            </div>
          )}
        </section>

        {/* Auction Teams Overview */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A]">
              Tournament Teams ({teamRows.length})
            </h2>
            <Link
              href="/teams"
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Manage Teams &amp; Players →
            </Link>
          </div>

          {teamRows.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {teamRows.map((t) => (
                <Link
                  key={t.id}
                  href={`/teams?team=${t.id}`}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-[#2563EB]"
                >
                  {t.logoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={t.logoUrl}
                      alt={t.name}
                      className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: t.primaryColor }}
                    >
                      {t.shortCode}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[#0F172A]">{t.name}</div>
                    <div className="text-xs text-slate-500">
                      {t.shortCode} • {squadCountByTeam.get(t.id) ?? 0} Players
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-8 text-center">
              <p className="text-sm font-semibold text-[#0F172A]">No teams loaded yet</p>
              <Link
                href="/teams"
                className="mt-3 inline-block rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Import Teams from Auction →
              </Link>
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
