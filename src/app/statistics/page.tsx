import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { RecomputeStandingsButton } from "@/components/statistics/RecomputeStandingsButton";
import { getDb } from "@/lib/db";
import {
  battingScorecards,
  bowlingScorecards,
  deliveries,
  innings,
  matches,
  players,
  standings,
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

export default async function StatisticsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string }>;
}) {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/statistics");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const { tournamentId: queryTournamentId } = await searchParams;

  const db = getDb();
  const [tournamentRows, teamRows, playerRows] = await Promise.all([
    db.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(25),
    db.select({ id: teams.id, name: teams.name, shortCode: teams.shortCode }).from(teams),
    db
      .select({
        id: players.id,
        displayName: players.displayName,
        playingRole: players.playingRole,
        careerStatsJson: players.careerStatsJson,
      })
      .from(players),
  ]);

  const activeTournament =
    tournamentRows.find((t) => t.id === queryTournamentId) ??
    tournamentRows.find((t) => t.status === "active") ??
    tournamentRows[0] ??
    null;

  const matchIds = activeTournament
    ? (
        await db
          .select({ id: matches.id })
          .from(matches)
          .where(eq(matches.tournamentId, activeTournament.id))
      ).map((m) => m.id)
    : [];

  const inningsIds =
    matchIds.length > 0
      ? (
          await db
            .select({ id: innings.id })
            .from(innings)
            .where(inArray(innings.matchId, matchIds))
        ).map((i) => i.id)
      : [];

  const [standingRows, battingRows, bowlingRows, deliveryRows] =
    activeTournament
      ? await Promise.all([
          db
            .select()
            .from(standings)
            .where(eq(standings.tournamentId, activeTournament.id))
            .orderBy(desc(standings.points), desc(standings.netRunRate)),
          inningsIds.length > 0
            ? db
                .select()
                .from(battingScorecards)
                .where(inArray(battingScorecards.inningsId, inningsIds))
            : Promise.resolve([]),
          inningsIds.length > 0
            ? db
                .select()
                .from(bowlingScorecards)
                .where(inArray(bowlingScorecards.inningsId, inningsIds))
            : Promise.resolve([]),
          matchIds.length > 0
            ? db
                .select({
                  shotZone: deliveries.shotZone,
                  runsBatter: deliveries.runsBatter,
                  noBallReason: deliveries.noBallReason,
                })
                .from(deliveries)
                .where(
                  and(inArray(deliveries.matchId, matchIds), eq(deliveries.isDeleted, false)),
                )
            : Promise.resolve([]),
        ])
      : [[], [], [], []];

  const teamMap = new Map(teamRows.map((t) => [t.id, t]));
  const playerMap = new Map(playerRows.map((p) => [p.id, p.displayName]));

  // Aggregate Top Batters
  const batterAgg = new Map<string, { runs: number; balls: number; fours: number; sixes: number }>();
  for (const row of battingRows) {
    const cur = batterAgg.get(row.playerId) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
    cur.runs += row.runs;
    cur.balls += row.ballsFaced;
    cur.fours += row.fours;
    cur.sixes += row.sixes;
    batterAgg.set(row.playerId, cur);
  }
  const topBatters = Array.from(batterAgg.entries())
    .sort((a, b) => b[1].runs - a[1].runs)
    .slice(0, 8);

  // Aggregate Top Bowlers
  const bowlerAgg = new Map<string, { wickets: number; runs: number; balls: number }>();
  for (const row of bowlingRows) {
    const cur = bowlerAgg.get(row.playerId) ?? { wickets: 0, runs: 0, balls: 0 };
    cur.wickets += row.wickets;
    cur.runs += row.runsConceded;
    cur.balls += row.legalBalls;
    bowlerAgg.set(row.playerId, cur);
  }
  const topBowlers = Array.from(bowlerAgg.entries())
    .sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)
    .slice(0, 8);

  // Aggregate Shot Zones
  const zoneTotals = new Map<string, number>();
  let totalZoneRuns = 0;
  for (const d of deliveryRows) {
    if (d.shotZone && d.shotZone !== "Defended / No Shot" && d.runsBatter > 0) {
      zoneTotals.set(d.shotZone, (zoneTotals.get(d.shotZone) ?? 0) + d.runsBatter);
      totalZoneRuns += d.runsBatter;
    }
  }
  const sortedZones = Array.from(zoneTotals.entries()).sort((a, b) => b[1] - a[1]);

  function numStat(stats: Record<string, string | number | null> | null | undefined, key: string): number {
    const raw = stats?.[key];
    if (raw === null || raw === undefined || raw === "") return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  const playersWithCareerStats = playerRows.filter(
    (p) => p.careerStatsJson && Object.keys(p.careerStatsJson).length > 0,
  );
  const careerBatLeaders = [...playersWithCareerStats]
    .filter((p) => numStat(p.careerStatsJson, "runs") > 0)
    .sort((a, b) => numStat(b.careerStatsJson, "runs") - numStat(a.careerStatsJson, "runs"))
    .slice(0, 8);
  const careerBowlLeaders = [...playersWithCareerStats]
    .filter((p) => numStat(p.careerStatsJson, "wickets") > 0)
    .sort((a, b) => {
      const wDiff = numStat(b.careerStatsJson, "wickets") - numStat(a.careerStatsJson, "wickets");
      if (wDiff !== 0) return wDiff;
      return numStat(a.careerStatsJson, "economy") - numStat(b.careerStatsJson, "economy");
    })
    .slice(0, 8);

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="statistics"
      title="Tournament Statistics & Standings"
      subtitle={
        activeTournament
          ? `Points table, NRR, player leaderboards, and Wagon Wheel zone analytics for ${activeTournament.name}`
          : "Points table, NRR, player leaderboards, and shot placement breakdowns."
      }
    >
      <div className="space-y-6">
        {/* Tournament Scope Switcher + Recompute NRR */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
          <form method="GET" action="/statistics" className="flex flex-wrap items-center gap-2">
            <label htmlFor="stats-tournament" className="text-xs font-bold text-[#0F172A]">
              Tournament:
            </label>
            <select
              id="stats-tournament"
              name="tournamentId"
              defaultValue={activeTournament?.id ?? ""}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
            >
              {tournamentRows.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.format} • {t.status})
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Load Stats
            </button>
          </form>

          {activeTournament ? (
            <RecomputeStandingsButton tournamentId={activeTournament.id} />
          ) : null}
        </section>

        {/* Points Table */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-[#0F172A]">
            Points Table &amp; Net Run Rate {activeTournament ? `(${activeTournament.name})` : ""}
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Team</th>
                  <th className="py-2 px-2 font-semibold">P</th>
                  <th className="py-2 px-2 font-semibold">W</th>
                  <th className="py-2 px-2 font-semibold">L</th>
                  <th className="py-2 px-2 font-semibold">T</th>
                  <th className="py-2 px-2 font-semibold">PTS</th>
                  <th className="py-2 pl-2 text-right font-semibold">NRR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {standingRows.map((s) => {
                  const t = teamMap.get(s.teamId);
                  const nrrNum = Number(s.netRunRate ?? 0);
                  return (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3 font-bold text-[#0F172A]">
                        {t?.name ?? "Team"} ({t?.shortCode ?? ""})
                      </td>
                      <td className="py-2.5 px-2">{s.played}</td>
                      <td className="py-2.5 px-2 font-semibold text-[#16A34A]">{s.won}</td>
                      <td className="py-2.5 px-2">{s.lost}</td>
                      <td className="py-2.5 px-2">{s.tied}</td>
                      <td className="py-2.5 px-2 font-bold">{s.points}</td>
                      <td
                        className={`py-2.5 pl-2 text-right font-mono font-semibold ${
                          nrrNum >= 0 ? "text-[#16A34A]" : "text-[#DC2626]"
                        }`}
                      >
                        {nrrNum >= 0 ? `+${nrrNum.toFixed(3)}` : nrrNum.toFixed(3)}
                      </td>
                    </tr>
                  );
                })}
                {standingRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No standings rows yet. Enroll teams in a tournament to populate the table.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        {/* Player Leaderboards & Shot Zones */}
        <section className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#0F172A]">Top Run-Scorers</h2>
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              {topBatters.map(([pid, st]) => (
                <div key={pid} className="flex items-center justify-between py-2">
                  <div>
                    <div className="font-semibold text-[#0F172A]">
                      {playerMap.get(pid) ?? "Batter"}
                    </div>
                    <div className="text-slate-500">
                      {st.balls}b • {st.fours}×4, {st.sixes}×6
                    </div>
                  </div>
                  <span className="text-sm font-bold text-[#2563EB]">{st.runs}</span>
                </div>
              ))}
              {topBatters.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No batting records yet.</p>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#0F172A]">Top Wicket-Takers</h2>
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              {topBowlers.map(([pid, st]) => (
                <div key={pid} className="flex items-center justify-between py-2">
                  <div>
                    <div className="font-semibold text-[#0F172A]">
                      {playerMap.get(pid) ?? "Bowler"}
                    </div>
                    <div className="text-slate-500">
                      {Math.floor(st.balls / 6)}.{st.balls % 6} ov • {st.runs} runs
                    </div>
                  </div>
                  <span className="text-sm font-bold text-[#DC2626]">{st.wickets} wkts</span>
                </div>
              ))}
              {topBowlers.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No bowling records yet.</p>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
            <h2 className="text-sm font-bold text-[#0F172A]">Wagon Wheel Shot Zones</h2>
            <div className="mt-3 space-y-2.5 text-xs">
              {sortedZones.map(([zone, runs]) => {
                const pct = totalZoneRuns > 0 ? Math.round((runs / totalZoneRuns) * 100) : 0;
                return (
                  <div key={zone}>
                    <div className="flex justify-between font-medium">
                      <span className="text-[#0F172A]">{zone}</span>
                      <span className="font-bold text-[#16A34A]">
                        {runs} runs ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-200">
                      <div
                        className="h-2 rounded-full bg-[#2563EB]"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {sortedZones.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">
                  Record deliveries with shot zones in Live Control to view zone distribution.
                </p>
              ) : null}
            </div>
          </div>
        </section>

        {/* Auction Career Baseline Stats */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">
                Auction Career Leaders (Baseline Stats)
              </h2>
              <p className="text-xs text-slate-500">
                Historical stats imported from player auction records ({playersWithCareerStats.length}{" "}
                player(s) with stats).
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                Career Run-Scorers
              </h3>
              <div className="mt-3 space-y-2 text-xs">
                {careerBatLeaders.map((p, idx) => {
                  const s = p.careerStatsJson;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-white px-3 py-2"
                    >
                      <div>
                        <div className="font-semibold text-[#0F172A]">
                          {idx + 1}. {p.displayName}
                        </div>
                        <div className="text-slate-500">
                          {String(s?.matches ?? "—")} M • SR {String(s?.strike_rate ?? "—")} • HS{" "}
                          {String(s?.highest_score ?? "—")}
                        </div>
                      </div>
                      <span className="text-sm font-bold text-[#2563EB]">
                        {String(s?.runs ?? 0)}
                      </span>
                    </div>
                  );
                })}
                {careerBatLeaders.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">
                    No auction career batting stats imported yet.
                  </p>
                ) : null}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                Career Wicket-Takers
              </h3>
              <div className="mt-3 space-y-2 text-xs">
                {careerBowlLeaders.map((p, idx) => {
                  const s = p.careerStatsJson;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-white px-3 py-2"
                    >
                      <div>
                        <div className="font-semibold text-[#0F172A]">
                          {idx + 1}. {p.displayName}
                        </div>
                        <div className="text-slate-500">
                          {String(s?.matches ?? "—")} M • Econ {String(s?.economy ?? "—")} • Best{" "}
                          {String(s?.best_bowling ?? "—")}
                        </div>
                      </div>
                      <span className="text-sm font-bold text-[#DC2626]">
                        {String(s?.wickets ?? 0)} wkts
                      </span>
                    </div>
                  );
                })}
                {careerBowlLeaders.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">
                    No auction career bowling stats imported yet.
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
