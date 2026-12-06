import Link from "next/link";
import { redirect } from "next/navigation";
import { count, desc, eq, inArray } from "drizzle-orm";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import { AdminShell } from "@/components/layout/AdminShell";
import { NotificationPrefsClient } from "@/components/notifications/NotificationPrefsClient";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  innings,
  matches,
  notificationPreferences,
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

export default async function AdminDashboardPage() {
  const ctx = await getServerSessionContext();
  if (!ctx) {
    redirect("/login?next=/dashboard");
  }

  if (!hasAnyOperatorAccess(ctx.assignments)) {
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  const db = getDb();
  const [
    tournamentRows,
    matchRows,
    teamRows,
    auditRows,
    [prefRow],
    [{ total: teamCount }],
  ] = await Promise.all([
    db.select().from(tournaments).orderBy(desc(tournaments.createdAt)).limit(5),
    db.select().from(matches).orderBy(desc(matches.updatedAt)).limit(8),
    db.select({ id: teams.id, name: teams.name, shortCode: teams.shortCode }).from(teams),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        resourceType: auditLogs.resourceType,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(5),
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, ctx.user.id))
      .limit(1),
    db.select({ total: count() }).from(teams),
  ]);

  const teamMap = new Map(teamRows.map((t) => [t.id, t]));
  const activeTournament =
    tournamentRows.find((t) => t.status === "active") ?? tournamentRows[0] ?? null;

  const liveOrFeaturedMatch =
    matchRows.find((m) => m.status === "live" || m.status === "toss" || m.status === "innings_break") ??
    matchRows[0] ??
    null;

  const featuredInnings = liveOrFeaturedMatch
    ? await db
        .select()
        .from(innings)
        .where(inArray(innings.matchId, [liveOrFeaturedMatch.id]))
    : [];

  const liveMatchCount = matchRows.filter(
    (m) => m.status === "live" || m.status === "toss" || m.status === "innings_break",
  ).length;
  const ytLiveMatch = matchRows.find((m) => m.youtubeBroadcastStatus === "live" || Boolean(m.youtubeLiveUrl));

  const initialPrefs = {
    matchStart: prefRow?.matchStart ?? true,
    wicketAlerts: prefRow?.wicketAlerts ?? true,
    milestones: prefRow?.milestones ?? true,
    officialUpdates: prefRow?.officialUpdates ?? true,
  };

  return (
    <AdminShell
      user={ctx.user}
      isSuperAdmin={isGlobalSuperAdmin(ctx.assignments)}
      simpleMode={isSimpleTournamentMode()}
      activeKey="dashboard"
      title="Admin Operations Dashboard"
      subtitle={
        activeTournament
          ? `Matchday command hub for ${activeTournament.name} (${activeTournament.format} • Season ${activeTournament.season})`
          : "Welcome to CricIntel Admin — create your first tournament to start matchday scoring."
      }
      actions={
        <>
          <Link
            href="/matches"
            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
          >
            + Schedule Match
          </Link>
          <Link
            href={liveOrFeaturedMatch ? `/scorer/${liveOrFeaturedMatch.id}` : "/scorer"}
            className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Open Live Control →
          </Link>
        </>
      }
    >
      <div className="space-y-6">
        {/* Top Metrics */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
            <div className="text-xs font-medium text-slate-500">Active Tournament</div>
            <div className="mt-1 truncate text-lg font-bold text-[#0F172A]">
              {activeTournament?.name ?? "None Configured"}
            </div>
            <span className="mt-2 inline-flex rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-semibold text-[#16A34A]">
              ● {activeTournament?.status ?? "Ready"} • {teamCount} Teams
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
            <div className="text-xs font-medium text-slate-500">Scheduled &amp; Live Matches</div>
            <div className="mt-1 text-lg font-bold text-[#0F172A]">
              {matchRows.length} Fixture(s)
            </div>
            <span
              className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                liveMatchCount > 0
                  ? "bg-[#FEF3C7] text-[#D97706]"
                  : "bg-slate-200 text-slate-700"
              }`}
            >
              {liveMatchCount} Live / In Progress
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
            <div className="text-xs font-medium text-slate-500">YouTube Broadcast</div>
            <div className="mt-1 text-lg font-bold text-[#0F172A]">
              {ytLiveMatch?.youtubeBroadcastStatus === "live"
                ? "Broadcast LIVE"
                : ytLiveMatch?.youtubeLiveUrl
                  ? "Stream Linked"
                  : "Not Linked"}
            </div>
            <span
              className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                ytLiveMatch?.youtubeBroadcastStatus === "live"
                  ? "bg-[#FEE2E2] text-[#DC2626]"
                  : "bg-slate-200 text-slate-700"
              }`}
            >
              {ytLiveMatch?.youtubeBroadcastStatus === "live"
                ? "● Live on YouTube"
                : "Configure in Matches"}
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
            <div className="text-xs font-medium text-slate-500">Scoring Engine &amp; Auth</div>
            <div className="mt-1 text-lg font-bold text-[#0F172A]">Transactional OK</div>
            <span className="mt-2 inline-flex rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-semibold text-[#16A34A]">
              ✓ Neon + Better Auth Active
            </span>
          </div>
        </section>

        {/* Featured Match Card + Quick Matchday Shortcuts */}
        <section className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            {liveOrFeaturedMatch ? (
              (() => {
                const home = teamMap.get(liveOrFeaturedMatch.homeTeamId);
                const away = teamMap.get(liveOrFeaturedMatch.awayTeamId);
                const inn1 = featuredInnings.find((i) => i.inningsNumber === 1);
                const inn2 = featuredInnings.find((i) => i.inningsNumber === 2);
                const isLive =
                  liveOrFeaturedMatch.status === "live" ||
                  liveOrFeaturedMatch.status === "toss" ||
                  liveOrFeaturedMatch.status === "innings_break";
                return (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            isLive
                              ? "bg-[#FEE2E2] text-[#DC2626]"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {isLive ? "● LIVE" : liveOrFeaturedMatch.status.toUpperCase()} • Match #
                          {liveOrFeaturedMatch.matchNumber}
                        </span>
                        <span className="text-xs text-slate-500">
                          {liveOrFeaturedMatch.venue}
                        </span>
                      </div>
                      {liveOrFeaturedMatch.youtubeBroadcastStatus === "live" ? (
                        <span className="rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-xs font-semibold text-[#DC2626]">
                          YouTube Live
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                        <div className="text-xs font-semibold text-slate-500">
                          {home?.name ?? "Home Team"} ({home?.shortCode ?? "HOME"})
                        </div>
                        <div className="mt-1 text-2xl font-bold text-[#0F172A]">
                          {inn1 && inn1.battingTeamId === liveOrFeaturedMatch.homeTeamId
                            ? `${inn1.totalRuns} / ${inn1.totalWickets}`
                            : inn2 && inn2.battingTeamId === liveOrFeaturedMatch.homeTeamId
                              ? `${inn2.totalRuns} / ${inn2.totalWickets}`
                              : "Ready"}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#2563EB]/30 bg-[#EFF6FF]/60 p-4">
                        <div className="text-xs font-semibold text-[#2563EB]">
                          {away?.name ?? "Away Team"} ({away?.shortCode ?? "AWAY"})
                        </div>
                        <div className="mt-1 text-2xl font-bold text-[#0F172A]">
                          {inn1 && inn1.battingTeamId === liveOrFeaturedMatch.awayTeamId
                            ? `${inn1.totalRuns} / ${inn1.totalWickets}`
                            : inn2 && inn2.battingTeamId === liveOrFeaturedMatch.awayTeamId
                              ? `${inn2.totalRuns} / ${inn2.totalWickets}`
                              : "Ready"}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                      <span className="text-xs text-slate-600">
                        {liveOrFeaturedMatch.resultSummary ??
                          "Open Live Match Control to score balls, record shot zones, and manage YouTube status."}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href={`/ai?matchId=${liveOrFeaturedMatch.id}`}
                          className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
                        >
                          AI Assistant
                        </Link>
                        <Link
                          href={`/scorer/${liveOrFeaturedMatch.id}`}
                          className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          Open Live Control →
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="py-8 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">No fixtures scheduled yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Create your tournament, add teams, and schedule your first fixture to start scoring.
                </p>
                <Link
                  href="/tournaments/manage"
                  className="mt-4 inline-block rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Open Tournament Setup →
                </Link>
              </div>
            )}
          </div>

          {/* Quick Matchday Workflow */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
            <h2 className="text-sm font-bold text-[#0F172A]">Quick Matchday Actions</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              One-click operator shortcuts
            </p>
            <div className="mt-4 space-y-2.5">
              <Link
                href="/scorer"
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]"
              >
                <span>1. Launch Ball-by-Ball Scorer</span>
                <span className="text-[#2563EB]">→</span>
              </Link>
              <Link
                href="/tournaments/manage"
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]"
              >
                <span>2. Manage Tournament &amp; Rules</span>
                <span className="text-[#2563EB]">→</span>
              </Link>
              <Link
                href="/teams"
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]"
              >
                <span>3. Register Teams &amp; Squads</span>
                <span className="text-[#2563EB]">→</span>
              </Link>
              <Link
                href="/matches"
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]"
              >
                <span>4. Update YouTube Broadcasts</span>
                <span className="text-[#2563EB]">→</span>
              </Link>
              <a
                href="/api/admin/backups"
                className="flex items-center justify-between rounded-lg border border-green-200 bg-[#F0FDF4] px-3.5 py-2.5 text-xs font-semibold text-[#16A34A] hover:border-[#16A34A]"
              >
                <span>5. Export JSON Tournament Backup</span>
                <span>↓</span>
              </a>
            </div>
          </div>
        </section>

        {/* Bottom Grid: Fixtures, Audit Trail, Notifications */}
        <section className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#0F172A]">Upcoming &amp; Recent Fixtures</h2>
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              {matchRows.slice(0, 4).map((m) => {
                const home = teamMap.get(m.homeTeamId)?.shortCode ?? "HOME";
                const away = teamMap.get(m.awayTeamId)?.shortCode ?? "AWAY";
                return (
                  <div key={m.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-semibold text-[#0F172A]">
                        Match #{m.matchNumber} • {home} vs {away}
                      </div>
                      <div className="text-slate-500">{m.venue}</div>
                    </div>
                    <Link
                      href={`/scorer/${m.id}`}
                      className="rounded-md bg-[#DBEAFE] px-2.5 py-1 font-semibold text-[#2563EB] hover:bg-blue-200"
                    >
                      Control
                    </Link>
                  </div>
                );
              })}
              {matchRows.length === 0 ? (
                <p className="py-4 text-slate-500">No matches scheduled yet.</p>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#0F172A]">Recent Operator Audit Trail</h2>
            <div className="mt-3 space-y-2 text-xs">
              {auditRows.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-3 py-2"
                >
                  <span className="truncate font-medium text-[#0F172A]">
                    {log.action} ({log.resourceType})
                  </span>
                  <span className="shrink-0 text-slate-500">
                    {log.createdAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              ))}
              {auditRows.length === 0 ? (
                <p className="py-4 text-slate-500">No audit events recorded yet.</p>
              ) : null}
            </div>
          </div>

          <NotificationPrefsClient initialPrefs={initialPrefs} />
        </section>
      </div>
    </AdminShell>
  );
}
