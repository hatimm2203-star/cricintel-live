import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  ScorerDeskClient,
  type SquadPlayerOption,
} from "@/components/scorer/ScorerDeskClient";
import { getDb } from "@/lib/db";
import { matchPlayingXis, matches, players, teamSquadMembers } from "@/lib/db/schema";
import { isAssignmentAuthorized } from "@/lib/rbac/guard";
import {
  getServerSessionContext,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";
import { buildMatchScorecardSnapshot } from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

export default async function ScorerDeskPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const parsed = z.string().uuid().safeParse(matchId);
  if (!parsed.success) {
    redirect("/scorer");
  }

  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect(`/login?next=/scorer/${parsed.data}`);
  }

  const db = getDb();
  const [match] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, parsed.data))
    .limit(1);

  if (!match) {
    redirect("/scorer");
  }

  const allowed = isAssignmentAuthorized(
    ctx.assignments,
    "scoring.record",
    { scopeType: "match", scopeId: match.id },
    { matchTournamentId: match.tournamentId },
  );

  if (!allowed) {
    return (
      <OperatorAccessDenied
        email={ctx.user.email}
        reason="Only an assigned match scorer or tournament admin may access Live Match Control."
      />
    );
  }

  const [snapshot, xiRows, squadRows] = await Promise.all([
    buildMatchScorecardSnapshot(db, match.id),
    db
      .select({
        teamId: matchPlayingXis.teamId,
        playerId: players.id,
        displayName: players.displayName,
        playingRole: players.playingRole,
      })
      .from(matchPlayingXis)
      .innerJoin(players, eq(matchPlayingXis.playerId, players.id))
      .where(eq(matchPlayingXis.matchId, match.id))
      .orderBy(asc(matchPlayingXis.battingOrderHint)),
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
  ]);

  const homeXi = xiRows.filter((x) => x.teamId === match.homeTeamId);
  const awayXi = xiRows.filter((x) => x.teamId === match.awayTeamId);

  const homePlayers: SquadPlayerOption[] =
    homeXi.length > 0 ? homeXi : squadRows.filter((s) => s.teamId === match.homeTeamId);
  const awayPlayers: SquadPlayerOption[] =
    awayXi.length > 0 ? awayXi : squadRows.filter((s) => s.teamId === match.awayTeamId);

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="live-control"
      title={`Live Match Control — Match #${match.matchNumber}`}
      subtitle={`${match.stageLabel} • ${match.venue}`}
      actions={
        <>
          <Link
            href={`/matches/${match.id}/setup`}
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            Playing XI &amp; Officials
          </Link>
          <Link
            href={`/matches/${match.id}`}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            Scorecard Review
          </Link>
        </>
      }
    >
      <ScorerDeskClient
        initialSnapshot={snapshot}
        homePlayers={homePlayers}
        awayPlayers={awayPlayers}
      />
    </AdminShell>
  );
}
