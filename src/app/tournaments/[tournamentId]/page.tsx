import Link from "next/link";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { Users, CalendarDays, ClipboardList, BarChart2 } from "lucide-react";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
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
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function TournamentDetailAdminPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  const parsed = z.string().uuid().safeParse(tournamentId);
  if (!parsed.success) {
    notFound();
  }

  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect(`/login?next=/tournaments/${parsed.data}`);
  }
  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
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
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="tournament"
      title={tournament.name}
      subtitle={`${tournament.format} • Season ${tournament.season} • Status: ${tournament.status}`}
      actions={
        <>
          <Link
            href="/tournaments/manage"
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            Edit Rules &amp; Status
          </Link>
          <Link
            href="/matches"
            className="rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Schedule &amp; YouTube Links
          </Link>
        </>
      }
    >
      <div className="space-y-8">
        {rules ? (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 font-semibold text-[#0F172A]">
              {rules.oversPerInnings} Overs / Innings
            </span>
            <span className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 font-semibold text-[#0F172A]">
              Max {rules.maxOversPerBowler} Overs / Bowler
            </span>
            <span className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 font-semibold text-[#16A34A]">
              Win {rules.winPoints} pts / Tie {rules.tiePoints} pt
            </span>
          </div>
        ) : null}

        <section>
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Users className="h-4 w-4 text-[#2563EB]" />
            Enrolled Teams &amp; Squads ({enrolledTeams.length})
          </h2>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {enrolledTeams.map((team) => {
              const roster = squadMembers.filter((m) => m.teamId === team.id);
              return (
                <div
                  key={team.id}
                  className="rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex items-center gap-3">
                    {team.logoUrl ? (
                      <Image
                        src={team.logoUrl}
                        alt={`${team.name} logo`}
                        width={40}
                        height={40}
                        className="h-10 w-10 rounded-lg border border-slate-200 object-cover"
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
                      <h3 className="text-base font-bold text-[#0F172A]">{team.name}</h3>
                      <p className="text-xs text-slate-500">
                        {team.shortCode} • {roster.length} squad players
                      </p>
                    </div>
                  </div>

                  <ul className="mt-4 divide-y divide-slate-100 text-xs">
                    {roster.map((player) => (
                      <li
                        key={player.playerId}
                        className="flex items-center justify-between py-2 text-[#0F172A]"
                      >
                        <span className="font-medium">
                          {player.jerseyNumber !== null ? `#${player.jerseyNumber} ` : ""}
                          {player.displayName}
                        </span>
                        <span className="text-[11px] text-slate-500">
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

        <section>
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <CalendarDays className="h-4 w-4 text-[#2563EB]" />
            Fixtures &amp; Match Setup ({fixtures.length})
          </h2>
          <div className="mt-3 space-y-3">
            {fixtures.map((match) => {
              const home = teamMap.get(match.homeTeamId);
              const away = teamMap.get(match.awayTeamId);
              return (
                <div
                  key={match.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4"
                >
                  <div>
                    <div className="text-xs text-slate-500">
                      Match #{match.matchNumber} • {match.stageLabel} • {match.venue}
                    </div>
                    <div className="mt-1 text-base font-bold text-[#0F172A]">
                      {home?.name ?? "Home"} ({home?.shortCode ?? "HOM"}) vs{" "}
                      {away?.name ?? "Away"} ({away?.shortCode ?? "AWY"})
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500">
                      <span>Status: {match.status}</span>
                      <span>
                        Playing XI: {match.playingXiLocked ? "Locked by Umpire" : "Open"}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/matches/${match.id}`}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                    >
                      Scorecard Review
                    </Link>
                    <Link
                      href={`/matches/${match.id}/setup`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                    >
                      <ClipboardList className="h-3.5 w-3.5" />
                      Playing XI &amp; Officials
                    </Link>
                    <Link
                      href={`/scorer/${match.id}`}
                      className="rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Live Control →
                    </Link>
                  </div>
                </div>
              );
            })}
            {fixtures.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-6 text-xs text-slate-500">
                No fixtures scheduled yet.
              </div>
            ) : null}
          </div>
        </section>

        <section>
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <BarChart2 className="h-4 w-4 text-[#16A34A]" />
            Points Table &amp; Net Run Rate
          </h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F8FAFC] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Team</th>
                  <th className="px-4 py-3 text-right font-semibold">P</th>
                  <th className="px-4 py-3 text-right font-semibold">W</th>
                  <th className="px-4 py-3 text-right font-semibold">L</th>
                  <th className="px-4 py-3 text-right font-semibold">T</th>
                  <th className="px-4 py-3 text-right font-semibold">NR</th>
                  <th className="px-4 py-3 text-right font-semibold">NRR</th>
                  <th className="px-4 py-3 text-right font-semibold">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {standingsRows.map((row) => {
                  const t = teamMap.get(row.teamId);
                  return (
                    <tr key={row.id}>
                      <td className="px-4 py-3 font-bold text-[#0F172A]">
                        {t?.name ?? "Team"} ({t?.shortCode ?? ""})
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">{row.played}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{row.won}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{row.lost}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{row.tied}</td>
                      <td className="px-4 py-3 text-right text-slate-600">{row.noResult}</td>
                      <td className="px-4 py-3 text-right font-mono text-[#0F172A]">
                        {Number(row.netRunRate) >= 0 ? `+${row.netRunRate}` : row.netRunRate}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#16A34A]">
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
      </div>
    </AdminShell>
  );
}
