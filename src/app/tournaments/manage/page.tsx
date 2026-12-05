import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { ShieldAlert } from "lucide-react";
import { getDb } from "@/lib/db";
import { players, teams, tournaments } from "@/lib/db/schema";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import { getServerSessionContext } from "@/lib/rbac/server";
import { TournamentConsoleClient } from "@/components/tournaments/TournamentConsoleClient";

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
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
        <div className="rounded-2xl border border-rose-500/30 bg-slate-900 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="mt-4 text-xl font-bold text-white">403 — Access Denied</h1>
          <p className="mt-2 text-xs text-slate-400">
            Tournament, Team, and Squad management requires an authorized operator role.
          </p>
          <Link
            href="/tournaments"
            className="mt-6 inline-block rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
          >
            Back to Tournaments
          </Link>
        </div>
      </main>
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
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-12">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <Link
            href="/tournaments"
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            ← Back to Tournaments
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-white">Tournament & Squad Console</h1>
          <p className="text-xs text-slate-400">
            Configure competitions, rosters, fixtures, and Vercel Blob media assets.
          </p>
        </div>
      </header>

      <TournamentConsoleClient
        initialTournaments={tournamentRows}
        initialTeams={teamRows}
        initialPlayers={playerRows}
        canCreateTournament={canCreateTournament}
      />
    </main>
  );
}
