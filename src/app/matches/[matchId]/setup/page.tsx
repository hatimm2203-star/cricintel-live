import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { MatchSetupClient } from "@/components/matches/MatchSetupClient";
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
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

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

  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect(`/login?next=/matches/${parsed.data}/setup`);
  }
  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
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

  const [homeTeamRow, awayTeamRow, squadRows, xiRows, officialRows, candidateUserRows] =
    await Promise.all([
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
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(desc(users.createdAt))
      .limit(100),
  ]);

  const hierarchy = {
    matchTournamentId: match.tournamentId,
    matchTeamIds: [match.homeTeamId, match.awayTeamId],
  };

  const canAssignOfficials = isAssignmentAuthorized(
    ctx.assignments,
    "officials.assign",
    { scopeType: "match", scopeId: match.id },
    hierarchy,
  );
  const canLockXi = isAssignmentAuthorized(
    ctx.assignments,
    "match.verify_xi",
    { scopeType: "match", scopeId: match.id },
    hierarchy,
  );
  const canSubmitHomeXi = isAssignmentAuthorized(
    ctx.assignments,
    "match.submit_xi",
    { scopeType: "match", scopeId: match.id, teamId: match.homeTeamId },
    hierarchy,
  );
  const canSubmitAwayXi = isAssignmentAuthorized(
    ctx.assignments,
    "match.submit_xi",
    { scopeType: "match", scopeId: match.id, teamId: match.awayTeamId },
    hierarchy,
  );

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="matches"
      title={`Match #${match.matchNumber} Setup: ${homeTeamRow[0].shortCode} vs ${awayTeamRow[0].shortCode}`}
      subtitle={`${match.stageLabel} • ${match.venue}`}
      actions={
        <>
          <Link
            href="/matches"
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            ← All Matches
          </Link>
          <Link
            href={`/scorer/${match.id}`}
            className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Open Live Control →
          </Link>
        </>
      }
    >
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
        isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
        candidateUsers={canAssignOfficials ? candidateUserRows : []}
      />
    </AdminShell>
  );
}
