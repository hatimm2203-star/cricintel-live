import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { MatchCenterClient } from "@/components/matches/MatchCenterClient";
import { getDb } from "@/lib/db";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";
import { buildMatchScorecardSnapshot } from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

export default async function MatchScorecardReviewPage({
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
    redirect(`/login?next=/matches/${parsed.data}`);
  }
  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const db = getDb();
  let snapshot;
  try {
    snapshot = await buildMatchScorecardSnapshot(db, parsed.data);
  } catch {
    notFound();
  }

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="matches"
      title={`Operator Scorecard Review — Match #${snapshot.match.matchNumber}`}
      subtitle={`${snapshot.match.stageLabel} • ${snapshot.match.venue}`}
      actions={
        <>
          <Link
            href={`/matches/${snapshot.match.id}/setup`}
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            Playing XI &amp; Officials
          </Link>
          <Link
            href={`/scorer/${snapshot.match.id}`}
            className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Open Live Control →
          </Link>
        </>
      }
    >
      <MatchCenterClient initialSnapshot={snapshot} />
    </AdminShell>
  );
}
