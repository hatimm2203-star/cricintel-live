import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ShieldAlert } from "lucide-react";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  matchPlayingXis,
  matches,
  players,
  teamSquadMembers,
} from "@/lib/db/schema";
import { isAssignmentAuthorized } from "@/lib/rbac/guard";
import { getServerSessionContext } from "@/lib/rbac/server";
import { buildMatchScorecardSnapshot } from "@/lib/scoring/service";
import {
  ScorerDeskClient,
  type SquadPlayerOption,
} from "@/components/scorer/ScorerDeskClient";

export const dynamic = "force-dynamic";

export default async function ScorerMatchPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const parsed = z.string().uuid().safeParse(matchId);
  if (!parsed.success) {
    redirect("/tournaments");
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
    redirect("/tournaments");
  }

  const allowed = isAssignmentAuthorized(
    ctx.assignments,
    "scoring.record",
    { scopeType: "match", scopeId: match.id },
    { matchTournamentId: match.tournamentId },
  );

  if (!allowed) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
        <div className="rounded-2xl border border-rose-500/30 bg-slate-900 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="mt-4 text-xl font-bold text-white">403 — Scorer Access Required</h1>
          <p className="mt-2 text-xs text-slate-400">
            Only an assigned match scorer or tournament admin may record official balls for this
            match.
          </p>
          <Link
            href={`/tournaments/${match.tournamentId}`}
            className="mt-6 inline-block rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
          >
            Back to Tournament
          </Link>
        </div>
      </main>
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
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href={`/tournaments/${match.tournamentId}`}
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            ← Tournament Hub
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-white">
            Scorer Desk — Match #{match.matchNumber}
          </h1>
          <p className="text-xs text-slate-400">
            {match.stageLabel} • {match.venue}
          </p>
        </div>

        <Link
          href={`/matches/${match.id}/setup`}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800"
        >
          Match Setup & XI
        </Link>
      </div>

      <ScorerDeskClient
        initialSnapshot={snapshot}
        homePlayers={homePlayers}
        awayPlayers={awayPlayers}
      />
    </main>
  );
}
