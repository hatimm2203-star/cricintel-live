import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  MatchesDirectoryClient,
  type MatchDirectoryItem,
} from "@/components/matches/MatchesDirectoryClient";
import { getDb } from "@/lib/db";
import { matches, teams, tournaments } from "@/lib/db/schema";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function MatchesAdminPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/matches");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const db = getDb();
  const [matchRows, tournamentRows, teamRows] = await Promise.all([
    db.select().from(matches).orderBy(desc(matches.createdAt)).limit(50),
    db
      .select({ id: tournaments.id, name: tournaments.name })
      .from(tournaments)
      .orderBy(desc(tournaments.createdAt)),
    db.select({ id: teams.id, name: teams.name, shortCode: teams.shortCode }).from(teams),
  ]);

  const tournamentMap = new Map(tournamentRows.map((t) => [t.id, t.name]));
  const teamMap = new Map(teamRows.map((t) => [t.id, t.shortCode]));

  const items: MatchDirectoryItem[] = matchRows.map((m) => ({
    id: m.id,
    tournamentId: m.tournamentId,
    tournamentName: tournamentMap.get(m.tournamentId) ?? "Tournament",
    matchNumber: m.matchNumber,
    stageLabel: m.stageLabel,
    venue: m.venue,
    status: m.status,
    homeCode: teamMap.get(m.homeTeamId) ?? "HOME",
    awayCode: teamMap.get(m.awayTeamId) ?? "AWAY",
    youtubeLiveUrl: m.youtubeLiveUrl,
    youtubeBroadcastStatus: m.youtubeBroadcastStatus,
    scheduledStart: m.scheduledStart.toISOString(),
  }));

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="matches"
      title="Matches & YouTube Broadcast Control"
      subtitle="Schedule fixtures, manage Playing XI & officials, configure official YouTube Live URLs, and launch Live Control."
    >
      <MatchesDirectoryClient
        initialMatches={items}
        tournaments={tournamentRows}
        teams={teamRows}
      />
    </AdminShell>
  );
}
