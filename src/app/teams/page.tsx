import { redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { TeamsPlayersClient } from "@/components/teams/TeamsPlayersClient";
import { getDb } from "@/lib/db";
import {
  mediaAssets,
  players,
  teamSquadMembers,
  teams,
  tournaments,
} from "@/lib/db/schema";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string }>;
}) {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/teams");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const { team: initialTeamFilter } = await searchParams;
  const db = getDb();

  const [tournamentRows, teamRows, playerRows, squadRows] = await Promise.all([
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
        logoUrl: mediaAssets.blobUrl,
      })
      .from(teams)
      .leftJoin(mediaAssets, eq(teams.logoAssetId, mediaAssets.id))
      .orderBy(asc(teams.name)),
    db
      .select({
        id: players.id,
        fullName: players.fullName,
        displayName: players.displayName,
        playingRole: players.playingRole,
        photoUrl: mediaAssets.blobUrl,
        careerStatsJson: players.careerStatsJson,
        auctionSoldPrice: players.auctionSoldPrice,
      })
      .from(players)
      .leftJoin(mediaAssets, eq(players.photoAssetId, mediaAssets.id))
      .orderBy(asc(players.fullName)),
    db
      .select({
        tournamentId: teamSquadMembers.tournamentId,
        teamId: teamSquadMembers.teamId,
        playerId: teamSquadMembers.playerId,
      })
      .from(teamSquadMembers)
      .where(and(eq(teamSquadMembers.isActive, true))),
  ]);

  const activeTournament =
    tournamentRows.find((t) => t.status === "active") ?? tournamentRows[0] ?? null;

  const teamByPlayer = new Map<string, string>();
  for (const s of squadRows) {
    if (!activeTournament || s.tournamentId === activeTournament.id) {
      teamByPlayer.set(s.playerId, s.teamId);
    } else if (!teamByPlayer.has(s.playerId)) {
      teamByPlayer.set(s.playerId, s.teamId);
    }
  }

  const enrichedPlayers = playerRows.map((p) => ({
    ...p,
    teamId: teamByPlayer.get(p.id) ?? null,
  }));

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="teams"
      title="Teams & Players"
      subtitle="Manage your auction squads, filter by team, edit/remove players, or import directly from auction data."
    >
      <TeamsPlayersClient
        tournaments={tournamentRows}
        initialTeams={teamRows}
        initialPlayers={enrichedPlayers}
        initialTeamFilter={initialTeamFilter ?? "all"}
      />
    </AdminShell>
  );
}
