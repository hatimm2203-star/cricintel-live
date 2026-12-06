import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Trophy, CalendarDays, Radio, ArrowRight, Settings2, BarChart2 } from "lucide-react";
import { getDb } from "@/lib/db";
import { matches, standings, teams, tournamentRules, tournaments } from "@/lib/db/schema";
import { getServerSessionContext, isSimpleTournamentMode } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const db = getDb();
  const [ctx, tournamentRows] = await Promise.all([
    getServerSessionContext(),
    db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        season: tournaments.season,
        format: tournaments.format,
        status: tournaments.status,
        description: tournaments.description,
        oversPerInnings: tournamentRules.oversPerInnings,
      })
      .from(tournaments)
      .leftJoin(tournamentRules, eq(tournaments.id, tournamentRules.tournamentId))
      .orderBy(desc(tournaments.createdAt))
      .limit(5),
  ]);

  const visibleTournaments = tournamentRows.filter(
    (t) => t.status !== "draft" && t.status !== "archived",
  );
  const activeTournament =
    visibleTournaments.find((t) => t.status === "active") ?? visibleTournaments[0] ?? null;

  const [fixtureRows, teamRows, standingsRows] = activeTournament
    ? await Promise.all([
        db
          .select()
          .from(matches)
          .where(eq(matches.tournamentId, activeTournament.id))
          .orderBy(desc(matches.createdAt))
          .limit(6),
        db.select({ id: teams.id, name: teams.name, shortCode: teams.shortCode }).from(teams),
        db
          .select()
          .from(standings)
          .where(eq(standings.tournamentId, activeTournament.id))
          .orderBy(desc(standings.points), desc(standings.netRunRate))
          .limit(8),
      ])
    : [[], [], []];

  const teamMap = new Map(teamRows.map((t) => [t.id, t]));
  const simpleMode = isSimpleTournamentMode();

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-12">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <Trophy className="h-3.5 w-3.5" />
            CricIntel Live {simpleMode ? "• Quick Tournament Mode" : ""}
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {activeTournament ? activeTournament.name : "Cricket Tournament & Live Scoring"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">
            {activeTournament
              ? `${activeTournament.format} • Season ${activeTournament.season} • ${activeTournament.oversPerInnings ?? 20} Overs — Live scores, ball-by-ball commentary, offline-ready scorer desk, and automatic points table.`
              : "Run your entire cricket tournament in one place: teams, squads, fixtures, live scoring, commentary, and points table."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/tournaments/manage"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Settings2 className="h-4 w-4" />
            Setup & Manage Tournament
          </Link>
          <Link
            href="/tournaments"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            All Tournaments
          </Link>
          <Link
            href={ctx ? "/dashboard" : "/login"}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-white"
          >
            {ctx ? `Signed in (${ctx.user.name})` : "Sign in / Register"}
          </Link>
        </div>
      </header>

      {/* Fixtures + Quick Scorer & Watch Live */}
      <section className="mt-10 grid gap-8 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
              <CalendarDays className="h-4 w-4 text-emerald-400" />
              Matches & Live Scoring
            </h2>
            {activeTournament ? (
              <Link
                href={`/tournaments/${activeTournament.id}`}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
              >
                Full Tournament View →
              </Link>
            ) : null}
          </div>

          <div className="space-y-3">
            {fixtureRows.map((match) => {
              const home = teamMap.get(match.homeTeamId);
              const away = teamMap.get(match.awayTeamId);
              const isLive = match.status === "live" || match.status === "toss";
              return (
                <div
                  key={match.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span>Match #{match.matchNumber}</span>
                      <span>•</span>
                      <span>{match.venue}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          isLive
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {match.status}
                      </span>
                    </div>
                    <div className="mt-1.5 text-base font-bold text-white">
                      {home?.name ?? "Home"} ({home?.shortCode ?? "H"}) vs{" "}
                      {away?.name ?? "Away"} ({away?.shortCode ?? "A"})
                    </div>
                    {match.resultSummary ? (
                      <div className="mt-1 text-xs text-emerald-300">{match.resultSummary}</div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/matches/${match.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      Watch Live
                    </Link>
                    <Link
                      href={`/scorer/${match.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
                    >
                      Score Match <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}

            {fixtureRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
                No matches scheduled yet. Click{" "}
                <Link href="/tournaments/manage" className="text-emerald-400 underline">
                  Setup & Manage Tournament
                </Link>{" "}
                to add teams, players, and fixtures in 1 minute.
              </div>
            ) : null}
          </div>
        </div>

        {/* Points Table Preview */}
        <div className="space-y-4 lg:col-span-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
            <BarChart2 className="h-4 w-4 text-emerald-400" />
            Points Table
          </h2>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5">Team</th>
                  <th className="px-2.5 py-2.5 text-right">P</th>
                  <th className="px-2.5 py-2.5 text-right">W</th>
                  <th className="px-2.5 py-2.5 text-right">NRR</th>
                  <th className="px-3.5 py-2.5 text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {standingsRows.map((row) => {
                  const t = teamMap.get(row.teamId);
                  return (
                    <tr key={row.id}>
                      <td className="px-3.5 py-2.5 font-semibold text-white">
                        {t?.shortCode ?? t?.name ?? "Team"}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-300">{row.played}</td>
                      <td className="px-2.5 py-2.5 text-right text-slate-300">{row.won}</td>
                      <td className="px-2.5 py-2.5 text-right font-mono text-slate-300">
                        {Number(row.netRunRate) >= 0 ? `+${row.netRunRate}` : row.netRunRate}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-emerald-300">
                        {row.points}
                      </td>
                    </tr>
                  );
                })}
                {standingsRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Points appear as teams enroll and complete matches.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}
