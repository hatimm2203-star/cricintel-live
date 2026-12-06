import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { TeamsPlayersClient } from "@/components/teams/TeamsPlayersClient";
import { getDb } from "@/lib/db";
import { players, teams, tournaments } from "@/lib/db/schema";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function TeamsPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/teams");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const db = getDb();
  const [tournamentRows, teamRows, playerRows] = await Promise.all([
    db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        format: tournaments.format,
        status: tournaments.status,
      })
      .from(tournaments)
      .orderBy(desc(tournaments.createdAt)),
    db
      .select({
        id: teams.id,
        name: teams.name,
        shortCode: teams.shortCode,
        primaryColor: teams.primaryColor,
      })
      .from(teams)
      .orderBy(desc(teams.createdAt)),
    db
      .select({
        id: players.id,
        fullName: players.fullName,
        displayName: players.displayName,
        playingRole: players.playingRole,
      })
      .from(players)
      .orderBy(desc(players.createdAt)),
  ]);

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="teams"
      title="Teams & Players Management"
      subtitle="Create franchises, register bulk/single squads, and upload crests or player photos."
    >
      <TeamsPlayersClient
        tournaments={tournamentRows}
        initialTeams={teamRows}
        initialPlayers={playerRows}
      />
    </AdminShell>
  );
}
