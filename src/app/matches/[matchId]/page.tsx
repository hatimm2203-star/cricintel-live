import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { buildMatchScorecardSnapshot } from "@/lib/scoring/service";
import { MatchCenterClient } from "@/components/matches/MatchCenterClient";

export const dynamic = "force-dynamic";

export default async function MatchCenterPage({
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
  let snapshot;
  try {
    snapshot = await buildMatchScorecardSnapshot(db, parsed.data);
  } catch {
    notFound();
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href={`/tournaments/${snapshot.match.tournamentId}`}
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            ← Tournament Hub
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-white">
            Match Center — Match #{snapshot.match.matchNumber}
          </h1>
          <p className="text-xs text-slate-400">
            {snapshot.match.stageLabel} • {snapshot.match.venue}
          </p>
        </div>

        <div className="flex gap-2">
          <Link
            href={`/matches/${snapshot.match.id}/setup`}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
          >
            Playing XI & Officials
          </Link>
          <Link
            href={`/scorer/${snapshot.match.id}`}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
          >
            Scorer Desk
          </Link>
        </div>
      </div>

      <MatchCenterClient initialSnapshot={snapshot} />
    </main>
  );
}
