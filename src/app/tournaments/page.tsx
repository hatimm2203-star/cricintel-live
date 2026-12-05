import Link from "next/link";
import Image from "next/image";
import { desc, eq } from "drizzle-orm";
import { Trophy, Calendar, Settings2, ArrowRight } from "lucide-react";
import { getDb } from "@/lib/db";
import { mediaAssets, tournamentRules, tournaments } from "@/lib/db/schema";
import { getServerSessionContext } from "@/lib/rbac/server";
import { isAssignmentAuthorized } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

export default async function TournamentsHubPage() {
  const db = getDb();
  const ctx = await getServerSessionContext();

  const rows = await db
    .select({
      id: tournaments.id,
      slug: tournaments.slug,
      name: tournaments.name,
      season: tournaments.season,
      format: tournaments.format,
      status: tournaments.status,
      description: tournaments.description,
      bannerUrl: mediaAssets.blobUrl,
      oversPerInnings: tournamentRules.oversPerInnings,
      maxOversPerBowler: tournamentRules.maxOversPerBowler,
    })
    .from(tournaments)
    .leftJoin(mediaAssets, eq(tournaments.bannerAssetId, mediaAssets.id))
    .leftJoin(tournamentRules, eq(tournaments.id, tournamentRules.tournamentId))
    .orderBy(desc(tournaments.createdAt));

  const visible = rows.filter((row) => {
    if (row.status !== "draft" && row.status !== "archived") return true;
    if (!ctx) return false;
    return isAssignmentAuthorized(ctx.assignments, "tournament.manage", {
      scopeType: "tournament",
      scopeId: row.id,
    });
  });

  const canAccessConsole = Boolean(
    ctx &&
      ctx.assignments.some((a) =>
        ["super_admin", "tournament_admin", "team_manager"].includes(a.role),
      ),
  );

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <Link href="/" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
            ← CricIntel Live
          </Link>
          <h1 className="mt-2 text-3xl font-bold text-white">Tournaments</h1>
          <p className="mt-1 text-xs text-slate-400">
            Active competitions, configured match rules, squads, and scheduled fixtures.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {canAccessConsole ? (
            <Link
              href="/tournaments/manage"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Operations Console
            </Link>
          ) : null}
          <Link
            href={ctx ? "/dashboard" : "/login"}
            className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            {ctx ? "Dashboard" : "Sign in"}
          </Link>
        </div>
      </header>

      <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((t) => (
          <Link
            key={t.id}
            href={`/tournaments/${t.id}`}
            className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/70 p-5 transition hover:border-emerald-500/50 hover:bg-slate-900"
          >
            <div>
              {t.bannerUrl ? (
                <div className="relative mb-4 h-32 w-full overflow-hidden rounded-xl border border-slate-800">
                  <Image
                    src={t.bannerUrl}
                    alt={`${t.name} banner`}
                    fill
                    className="object-cover"
                  />
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <Trophy className="h-3 w-3" />
                  {t.format} • {t.season}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] uppercase text-slate-300">
                  {t.status}
                </span>
              </div>

              <h2 className="mt-3 text-lg font-bold text-white group-hover:text-emerald-300">
                {t.name}
              </h2>
              {t.description ? (
                <p className="mt-2 line-clamp-2 text-xs text-slate-400">{t.description}</p>
              ) : null}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                {t.oversPerInnings ?? 20} ov / {t.maxOversPerBowler ?? 4} max bowler
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                Open <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>
        ))}

        {visible.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
            No public tournaments yet. Sign in as an admin to create your first competition.
          </div>
        ) : null}
      </section>
    </main>
  );
}
