import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { Shield, Users, CalendarDays, ClipboardList, BarChart2 } from "lucide-react";
import { getDb } from "@/lib/db";
import {
  matches,
  mediaAssets,
  players,
  standings,
  teamSquadMembers,
  teams,
  tournamentRules,
  tournamentTeams,
  tournaments,
} from "@/lib/db/schema";
import { isAssignmentAuthorized } from "@/lib/rbac/guard";
import { getServerSessionContext } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  const parsed = z.string().uuid().safeParse(tournamentId);
  if (!parsed.success) {
    notFound();
  }

  const db = getDb();
  const [tournament] = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      slug: tournaments.slug,
      season: tournaments.season,
      format: tournaments.format,
      status: tournaments.status,
      description: tournaments.description,
    })
    .from(tournaments)
    .where(eq(tournaments.id, parsed.data))
    .limit(1);

  if (!tournament) {
    notFound();
  }

  if (tournament.status === "draft" || tournament.status === "archived") {
    const ctx = await getServerSessionContext();
    const canSee =
      ctx &&
      isAssignmentAuthorized(ctx.assignments, "tournament.manage", {
        scopeType: "tournament",
        scopeId: tournament.id,
      });
    if (!canSee) {
      notFound();
    }
  }

  const [rules] = await db
    .select()
    .from(tournamentRules)
    .where(eq(tournamentRules.tournamentId, tournament.id))
    .limit(1);

  const enrolledTeams = await db
    .select({
      id: teams.id,
      name: teams.name,
      shortCode: teams.shortCode,
      primaryColor: teams.primaryColor,
      logoUrl: mediaAssets.blobUrl,
    })
    .from(tournamentTeams)
    .innerJoin(teams, eq(tournamentTeams.teamId, teams.id))
    .leftJoin(mediaAssets, eq(teams.logoAssetId, mediaAssets.id))
    .where(eq(tournamentTeams.tournamentId, tournament.id));

  const squadMembers = await db
    .select({
      teamId: teamSquadMembers.teamId,
      playerId: players.id,
      displayName: players.displayName,
      playingRole: players.playingRole,
      squadRole: teamSquadMembers.squadRole,
      jerseyNumber: players.jerseyNumber,
    })
    .from(teamSquadMembers)
    .innerJoin(players, eq(teamSquadMembers.playerId, players.id))
    .where(
      and(
        eq(teamSquadMembers.tournamentId, tournament.id),
        eq(teamSquadMembers.isActive, true),
      ),
    );

  const fixtures = await db
    .select()
    .from(matches)
    .where(eq(matches.tournamentId, tournament.id))
    .orderBy(asc(matches.matchNumber), asc(matches.scheduledStart));

  const standingsRows = await db
    .select()
    .from(standings)
    .where(eq(standings.tournamentId, tournament.id))
    .orderBy(desc(standings.points), desc(standings.won), desc(standings.netRunRate));

  const teamMap = new Map(enrolledTeams.map((t) => [t.id, t]));

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-12">
      <div className="border-b border-slate-800 pb-6">
        <Link
          href="/tournaments"
          className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
        >
          ← All Tournaments
        </Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-white">{tournament.name}</h1>
            <p className="mt-1 text-xs text-slate-400">
              {tournament.format} • Season {tournament.season} • Status: {tournament.status}
            </p>
          </div>
          {rules ? (
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
                {rules.oversPerInnings} Overs / Innings
              </span>
              <span className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
                Max {rules.maxOversPerBowler} Overs / Bowler
              </span>
              <span className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300">
                Win {rules.winPoints} pts / Tie {rules.tiePoints} pt
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <section className="mt-8">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
          <Users className="h-4 w-4 text-emerald-400" />
          Enrolled Teams & Squads ({enrolledTeams.length})
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {enrolledTeams.map((team) => {
            const roster = squadMembers.filter((m) => m.teamId === team.id);
            return (
              <div
                key={team.id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
              >
                <div className="flex items-center gap-3">
                  {team.logoUrl ? (
                    <Image
                      src={team.logoUrl}
                      alt={`${team.name} logo`}
                      width={40}
                      height={40}
                      className="h-10 w-10 rounded-lg border border-slate-700 object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-xs font-bold text-white"
                      style={{ backgroundColor: team.primaryColor }}
                    >
                      {team.shortCode}
                    </div>
                  )}
                  <div>
                    <h3 className="text-base font-bold text-white">{team.name}</h3>
                    <p className="text-xs text-slate-400">
                      {team.shortCode} • {roster.length} squad players
                    </p>
                  </div>
                </div>

                <ul className="mt-4 divide-y divide-slate-800/80 text-xs">
                  {roster.map((player) => (
                    <li
                      key={player.playerId}
                      className="flex items-center justify-between py-2 text-slate-300"
                    >
                      <span>
                        {player.jerseyNumber !== null ? `#${player.jerseyNumber} ` : ""}
                        {player.displayName}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {player.playingRole}
                        {player.squadRole !== "player" ? ` • ${player.squadRole}` : ""}
                      </span>
                    </li>
                  ))}
                  {roster.length === 0 ? (
                    <li className="py-2 text-slate-500">No players registered yet.</li>
                  ) : null}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
          <CalendarDays className="h-4 w-4 text-emerald-400" />
          Fixtures & Match Setup ({fixtures.length})
        </h2>
        <div className="mt-4 space-y-3">
          {fixtures.map((match) => {
            const home = teamMap.get(match.homeTeamId);
            const away = teamMap.get(match.awayTeamId);
            return (
              <div
                key={match.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
              >
                <div>
                  <div className="text-xs text-slate-400">
                    Match #{match.matchNumber} • {match.stageLabel} • {match.venue}
                  </div>
                  <div className="mt-1 text-base font-semibold text-white">
                    {home?.name ?? "Home"} ({home?.shortCode ?? "HOM"}) vs{" "}
                    {away?.name ?? "Away"} ({away?.shortCode ?? "AWY"})
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                    <span>Status: {match.status}</span>
                    <span>
                      Playing XI: {match.playingXiLocked ? "Locked by Umpire" : "Open"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/matches/${match.id}`}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Match Center
                  </Link>
                  <Link
                    href={`/matches/${match.id}/setup`}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Playing XI & Officials
                  </Link>
                  <Link
                    href={`/scorer/${match.id}`}
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                  >
                    Open Scorer Desk
                  </Link>
                </div>
              </div>
            );
          })}
          {fixtures.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-6 text-xs text-slate-500">
              No fixtures scheduled yet.
            </div>
          ) : null}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-400">
          <BarChart2 className="h-4 w-4 text-emerald-400" />
          Points Table & Net Run Rate
        </h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
              <tr>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3 text-right">P</th>
                <th className="px-4 py-3 text-right">W</th>
                <th className="px-4 py-3 text-right">L</th>
                <th className="px-4 py-3 text-right">T</th>
                <th className="px-4 py-3 text-right">NR</th>
                <th className="px-4 py-3 text-right">NRR</th>
                <th className="px-4 py-3 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {standingsRows.map((row) => {
                const t = teamMap.get(row.teamId);
                return (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-semibold text-white">
                      {t?.name ?? "Team"} ({t?.shortCode ?? ""})
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300">{row.played}</td>
                    <td className="px-4 py-3 text-right text-slate-300">{row.won}</td>
                    <td className="px-4 py-3 text-right text-slate-300">{row.lost}</td>
                    <td className="px-4 py-3 text-right text-slate-300">{row.tied}</td>
                    <td className="px-4 py-3 text-right text-slate-300">{row.noResult}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-200">
                      {Number(row.netRunRate) >= 0 ? `+${row.netRunRate}` : row.netRunRate}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-300">
                      {row.points}
                    </td>
                  </tr>
                );
              })}
              {standingsRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-4 text-center text-slate-500">
                    Standings initialize as teams enroll and matches complete.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="mt-10 flex items-center gap-2 text-xs text-slate-500">
        <Shield className="h-3.5 w-3.5" />
        All mutations enforce Better Auth + tournament/team/match scoped RBAC server-side.
      </footer>
    </main>
  );
}
