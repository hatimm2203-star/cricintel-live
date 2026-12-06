import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { AiAssistantClient } from "@/components/ai/AiAssistantClient";
import { getDb } from "@/lib/db";
import { aiInsights, matches, teams } from "@/lib/db/schema";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function AiAssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ matchId?: string }>;
}) {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/ai");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const { matchId: requestedMatchId } = await searchParams;
  const db = getDb();

  const [matchRows, teamRows] = await Promise.all([
    db.select().from(matches).orderBy(desc(matches.updatedAt)).limit(30),
    db.select({ id: teams.id, shortCode: teams.shortCode }).from(teams),
  ]);

  const teamMap = new Map(teamRows.map((t) => [t.id, t.shortCode]));
  const options = matchRows.map((m) => ({
    id: m.id,
    status: m.status,
    label: `Match #${m.matchNumber} — ${teamMap.get(m.homeTeamId) ?? "HOME"} vs ${teamMap.get(m.awayTeamId) ?? "AWAY"}`,
  }));

  const activeMatchId =
    (requestedMatchId && options.some((o) => o.id === requestedMatchId)
      ? requestedMatchId
      : options[0]?.id) ?? "";

  const [latestInsight] = activeMatchId
    ? await db
        .select()
        .from(aiInsights)
        .where(eq(aiInsights.matchId, activeMatchId))
        .orderBy(desc(aiInsights.generatedAt))
        .limit(1)
    : [];

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="ai-assistant"
      title="AI Cricket Assistant"
      subtitle="Read-only tactical intelligence, momentum briefs, and match reports grounded in verified Neon scorecards."
    >
      <AiAssistantClient
        matches={options}
        initialMatchId={activeMatchId}
        initialInsight={
          latestInsight
            ? {
                id: latestInsight.id,
                matchId: latestInsight.matchId,
                generatedAt: latestInsight.generatedAt.toISOString(),
                contentJson: latestInsight.contentJson as unknown as Parameters<
                  typeof AiAssistantClient
                >[0]["initialInsight"] extends infer T
                  ? T extends { contentJson: infer C }
                    ? C
                    : never
                  : never,
              }
            : null
        }
      />
    </AdminShell>
  );
}
