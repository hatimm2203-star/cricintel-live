import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { TournamentConsoleClient } from "@/components/tournaments/TournamentConsoleClient";
import { getDb } from "@/lib/db";
import { players, teams, tournaments } from "@/lib/db/schema";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import {
  getServerSessionContext,
  isGlobalSuperAdmin,
  isSimpleTournamentMode,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function ManageTournamentsPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/tournaments/manage");
  }

  const canManageOps = ctx.assignments.some((a) => {
    const perms = ROLE_PERMISSIONS[a.role];
    return (
      perms.includes("*") ||
      perms.includes("tournament.manage") ||
      perms.includes("team.manage") ||
      perms.includes("squad.manage") ||
      perms.includes("fixture.manage")
    );
  });

  if (!canManageOps) {
    return (
      <OperatorAccessDenied
        email={ctx.user.email}
        reason="Tournament and squad management requires an authorized operator role."
      />
    );
  }

  const canCreateTournament = ctx.assignments.some(
    (a) =>
      a.scopeType === "global" &&
      (ROLE_PERMISSIONS[a.role].includes("*") ||
        ROLE_PERMISSIONS[a.role].includes("tournament.manage")),
  );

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
      .select({ id: teams.id, name: teams.name, shortCode: teams.shortCode })
      .from(teams),
    db
      .select({ id: players.id, fullName: players.fullName, displayName: players.displayName })
      .from(players),
  ]);

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="tournament"
      title="Tournament Management"
      subtitle="Configure competitions, status lifecycle, rules, squads, fixtures, and NRR standings."
      actions={
        <Link
          href="/tournaments"
          className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
        >
          Browse All Tournaments
        </Link>
      }
    >
      <TournamentConsoleClient
        initialTournaments={tournamentRows}
        initialTeams={teamRows}
        initialPlayers={playerRows}
        canCreateTournament={canCreateTournament}
      />
    </AdminShell>
  );
}
