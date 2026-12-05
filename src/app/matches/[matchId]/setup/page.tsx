import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  matchOfficials,
  matchPlayingXis,
  matches,
  players,
  teamSquadMembers,
  teams,
  users,
} from "@/lib/db/schema";
import { isAssignmentAuthorized } from "@/lib/rbac/guard";
import { getServerSessionContext, isGlobalSuperAdmin } from "@/lib/rbac/server";
import { MatchSetupClient } from "@/components/matches/MatchSetupClient";

export const dynamic = "force-dynamic";

export default async function MatchSetupPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const parsed = z.string().uuid().safeParse(matchId);
  if (!parsed.success) {
    notFound();
  }

  const db = getDb();
  const [match] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, parsed.data))
    .limit(1);

  if (!match) {
    notFound();
  }

  const [homeTeamRow, awayTeamRow] = await Promise.all([
    db
      .select({ id: teams.id, name: teams.name, shortCode: teams.shortCode })
      .from(teams)
      .where(eq(teams.id, match.homeTeamId))
      .limit(1),
    db
      .select({ id: teams.id, name: teams.name, shortCode: teams.shortCode })
      .from(teams)
      .where(eq(teams.id, match.awayTeamId))
      .limit(1),
  ]);

  if (!homeTeamRow[0] || !awayTeamRow[0]) {
    notFound();
  }

  const [squadRows, xiRows, officialRows, ctx] = await Promise.all([
    db
      .select({
        teamId: teamSquadMembers.teamId,
        playerId: players.id,
        displayName: players.displayName,
        playingRole: players.playingRole,
      })
      .from(teamSquadMembers)
      .innerJoin(players, eq(teamSquadMembers.playerId, players.id))
      .where(
        and(
          eq(teamSquadMembers.tournamentId, match.tournamentId),
          eq(teamSquadMembers.isActive, true),
        ),
      ),
    db
      .select({
        teamId: matchPlayingXis.teamId,
        playerId: matchPlayingXis.playerId,
      })
      .from(matchPlayingXis)
      .where(eq(matchPlayingXis.matchId, match.id))
      .orderBy(asc(matchPlayingXis.battingOrderHint)),
    db
      .select({
        id: matchOfficials.id,
        userId: matchOfficials.userId,
        userName: users.name,
        officialRole: matchOfficials.officialRole,
      })
      .from(matchOfficials)
      .innerJoin(users, eq(matchOfficials.userId, users.id))
      .where(eq(matchOfficials.matchId, match.id)),
    getServerSessionContext(),
  ]);

  const hierarchy = {
    matchTournamentId: match.tournamentId,
    matchTeamIds: [match.homeTeamId, match.awayTeamId],
  };

  const canAssignOfficials = Boolean(
    ctx &&
      isAssignmentAuthorized(
        ctx.assignments,
        "officials.assign",
        { scopeType: "match", scopeId: match.id },
        hierarchy,
      ),
  );
  const canLockXi = Boolean(
    ctx &&
      isAssignmentAuthorized(
        ctx.assignments,
        "match.verify_xi",
        { scopeType: "match", scopeId: match.id },
        hierarchy,
      ),
  );
  const canSubmitHomeXi = Boolean(
    ctx &&
      isAssignmentAuthorized(
        ctx.assignments,
        "match.submit_xi",
        { scopeType: "match", scopeId: match.id, teamId: match.homeTeamId },
        hierarchy,
      ),
  );
  const canSubmitAwayXi = Boolean(
    ctx &&
      isAssignmentAuthorized(
        ctx.assignments,
        "match.submit_xi",
        { scopeType: "match", scopeId: match.id, teamId: match.awayTeamId },
        hierarchy,
      ),
  );

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-12">
      <div className="mb-8">
        <Link
          href={`/tournaments/${match.tournamentId}`}
          className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
        >
          ← Back to Tournament
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-white">
          Match #{match.matchNumber}: {homeTeamRow[0].shortCode} vs {awayTeamRow[0].shortCode}
        </h1>
        <p className="text-xs text-slate-400">
          {match.stageLabel} • {match.venue}
        </p>
      </div>

      <MatchSetupClient
        matchId={match.id}
        homeTeam={homeTeamRow[0]}
        awayTeam={awayTeamRow[0]}
        homeSquad={squadRows.filter((s) => s.teamId === match.homeTeamId)}
        awaySquad={squadRows.filter((s) => s.teamId === match.awayTeamId)}
        initialOfficials={officialRows}
        initialXiPlayerIds={{
          home: xiRows.filter((x) => x.teamId === match.homeTeamId).map((x) => x.playerId),
          away: xiRows.filter((x) => x.teamId === match.awayTeamId).map((x) => x.playerId),
        }}
        initialLocked={match.playingXiLocked}
        canAssignOfficials={canAssignOfficials}
        canLockXi={canLockXi}
        canSubmitHomeXi={canSubmitHomeXi}
        canSubmitAwayXi={canSubmitAwayXi}
        isSuperAdmin={Boolean(ctx && isGlobalSuperAdmin(ctx.assignments))}
      />
    </main>
  );
}
