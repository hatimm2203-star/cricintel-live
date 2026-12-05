"use client";

import { useEffect, useMemo, useState } from "react";
import Ably from "ably";
import { Radio, RefreshCw, BarChart3, ListOrdered, MessageSquare } from "lucide-react";
import type { MatchScorecardSnapshot } from "@/lib/scoring/service";
import type { MatchRealtimePayload } from "@/lib/realtime/ably";
import { buildDeterministicMatchInsight } from "@/lib/ai/insights";
import { formatOvers } from "@/lib/scoring/engine";

const LIVE_MATCH_STATUSES = new Set([
  "toss",
  "live",
  "innings_break",
  "rain_delay",
]);

type TabKey = "live" | "scorecard" | "analytics";

export function MatchCenterClient({
  initialSnapshot,
}: {
  initialSnapshot: MatchScorecardSnapshot;
}) {
  const [snapshot, setSnapshot] = useState<MatchScorecardSnapshot>(initialSnapshot);
  const [transportMode, setTransportMode] = useState<
    "idle" | "ably" | "polling"
  >("idle");
  const [activeTab, setActiveTab] = useState<TabKey>("live");
  const [selectedInningsIdx, setSelectedInningsIdx] = useState(
    Math.max(0, initialSnapshot.innings.length - 1),
  );

  const matchId = snapshot.match.id;
  const isMatchActive = LIVE_MATCH_STATUSES.has(snapshot.match.status);

  useEffect(() => {
    if (!isMatchActive) {
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    let ablyClient: Ably.Realtime | null = null;

    const startPolling = () => {
      if (cancelled || pollTimer !== null) return;
      setTransportMode("polling");
      pollTimer = window.setInterval(async () => {
        try {
          const activeInn =
            snapshot.innings.find(
              (i) => i.inningsNumber === snapshot.match.currentInningsNumber,
            ) ?? snapshot.innings[snapshot.innings.length - 1];
          const seq = activeInn?.lastSequenceNumber ?? 0;
          const res = await fetch(
            `/api/matches/${matchId}/live?sinceSeq=${seq}`,
          );
          if (!res.ok) return;
          const data = (await res.json()) as {
            snapshot?: MatchScorecardSnapshot;
            hasChanges?: boolean;
          };
          if (data.snapshot && data.hasChanges !== false && !cancelled) {
            setSnapshot(data.snapshot);
          }
        } catch {
          // ignore transient poll failures
        }
      }, 4000);
    };

    const connectRealtime = async () => {
      try {
        const probe = await fetch(
          `/api/realtime/token?matchId=${matchId}&scope=live`,
        );
        if (!probe.ok) {
          startPolling();
          return;
        }
        const meta = (await probe.json()) as { enabled?: boolean };
        if (!meta.enabled) {
          startPolling();
          return;
        }

        ablyClient = new Ably.Realtime({
          authUrl: `/api/realtime/token?matchId=${matchId}&scope=live&raw=1`,
        });

        ablyClient.connection.on("connected", () => {
          if (!cancelled) setTransportMode("ably");
        });
        ablyClient.connection.on("failed", () => {
          startPolling();
        });

        const channel = ablyClient.channels.get(`match:${matchId}:live`);
        channel.subscribe((msg) => {
          const payload = msg.data as MatchRealtimePayload | undefined;
          if (payload?.snapshot && !cancelled) {
            setSnapshot(payload.snapshot);
          }
        });
      } catch {
        startPolling();
      }
    };

    void connectRealtime();

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (ablyClient) {
        ablyClient.close();
      }
    };
  }, [
    isMatchActive,
    matchId,
    snapshot.innings,
    snapshot.match.currentInningsNumber,
  ]);

  const activeInnings =
    snapshot.innings[selectedInningsIdx] ??
    snapshot.innings[snapshot.innings.length - 1] ??
    null;

  const homeTeam = snapshot.teams[snapshot.match.homeTeamId];
  const awayTeam = snapshot.teams[snapshot.match.awayTeamId];

  const crr = useMemo(() => {
    if (!activeInnings || activeInnings.legalBalls === 0) return "0.00";
    const overs = activeInnings.legalBalls / snapshot.rules.ballsPerOver;
    return (activeInnings.totalRuns / overs).toFixed(2);
  }, [activeInnings, snapshot.rules.ballsPerOver]);

  const rrr = useMemo(() => {
    if (!activeInnings?.targetRuns) return null;
    const totalBallsAllowed =
      activeInnings.maxOvers * snapshot.rules.ballsPerOver;
    const ballsLeft = Math.max(0, totalBallsAllowed - activeInnings.legalBalls);
    const runsNeeded = Math.max(
      0,
      activeInnings.targetRuns - activeInnings.totalRuns,
    );
    if (ballsLeft === 0 || runsNeeded === 0) return null;
    return ((runsNeeded * snapshot.rules.ballsPerOver) / ballsLeft).toFixed(2);
  }, [activeInnings, snapshot.rules.ballsPerOver]);

  // Over-by-over Manhattan chart data from recentDeliveries
  const overRuns = useMemo(() => {
    if (!activeInnings) return [];
    const byOver = new Map<number, number>();
    for (const d of activeInnings.recentDeliveries) {
      byOver.set(d.overNumber, (byOver.get(d.overNumber) ?? 0) + d.totalRunsOnBall);
    }
    return Array.from(byOver.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([over, runs]) => ({ over, runs }));
  }, [activeInnings]);

  const maxOverRuns = Math.max(10, ...overRuns.map((o) => o.runs));
  const deterministicBrief = useMemo(
    () => buildDeterministicMatchInsight(snapshot),
    [snapshot],
  );

  return (
    <div className="space-y-6">
      {/* Broadcast Score Header */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {homeTeam?.name ?? "Home"} vs {awayTeam?.name ?? "Away"} •{" "}
            {snapshot.match.venue}
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
              !isMatchActive
                ? "bg-slate-800 text-slate-300"
                : transportMode === "ably"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-sky-500/15 text-sky-300"
            }`}
          >
            {isMatchActive ? (
              transportMode === "ably" ? (
                <>
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                  Live via Ably Edge
                </>
              ) : (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Live via Cached Sync
                </>
              )
            ) : (
              <>Status: {snapshot.match.status}</>
            )}
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {snapshot.innings.map((inn, idx) => {
            const team = snapshot.teams[inn.battingTeamId];
            return (
              <button
                key={inn.id}
                type="button"
                onClick={() => setSelectedInningsIdx(idx)}
                className={`rounded-xl border p-4 text-left transition ${
                  idx === selectedInningsIdx
                    ? "border-emerald-500/60 bg-slate-950"
                    : "border-slate-800 bg-slate-950/50 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">
                    {team?.name ?? "Team"} ({team?.shortCode ?? ""}) — Inn{" "}
                    {inn.inningsNumber}
                  </span>
                  <span className="text-[11px] text-slate-500">{inn.status}</span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold text-white">
                    {inn.totalRuns}/{inn.totalWickets}
                  </span>
                  <span className="text-sm font-medium text-emerald-400">
                    ({inn.oversDisplay} ov)
                  </span>
                </div>
              </button>
            );
          })}
          {snapshot.innings.length === 0 ? (
            <div className="col-span-full rounded-xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-400">
              Match scheduled — awaiting toss and first ball.
            </div>
          ) : null}
        </div>

        {activeInnings ? (
          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span>
              CRR: <strong className="text-white">{crr}</strong>
            </span>
            {activeInnings.targetRuns ? (
              <span>
                Target: <strong className="text-amber-300">{activeInnings.targetRuns}</strong>
              </span>
            ) : null}
            {rrr ? (
              <span>
                RRR: <strong className="text-amber-300">{rrr}</strong>
              </span>
            ) : null}
            {snapshot.match.resultSummary ? (
              <span className="font-semibold text-emerald-300">
                {snapshot.match.resultSummary}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Navigation Tabs */}
      <div className="flex gap-2 border-b border-slate-800 pb-3">
        {[
          { key: "live" as const, label: "Commentary & Timeline", icon: MessageSquare },
          { key: "scorecard" as const, label: "Full Scorecard", icon: ListOrdered },
          { key: "analytics" as const, label: "Over Analytics", icon: BarChart3 },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                activeTab === tab.key
                  ? "bg-emerald-500 text-slate-950"
                  : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Live Timeline & Commentary */}
      {activeTab === "live" ? (
        <div className="space-y-6">
          {activeInnings && activeInnings.recentDeliveries.length > 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="mb-2 text-xs font-semibold text-slate-400">
                Recent Deliveries
              </div>
              <div className="flex flex-wrap gap-2">
                {activeInnings.recentDeliveries.slice(-18).map((d) => {
                  const label = d.isWicket
                    ? "W"
                    : d.extraType === "wide"
                      ? `${d.totalRunsOnBall}Wd`
                      : d.extraType === "noball"
                        ? `${d.totalRunsOnBall}Nb`
                        : `${d.totalRunsOnBall}`;
                  return (
                    <span
                      key={d.id}
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-bold ${
                        d.isWicket
                          ? "bg-rose-500 text-white"
                          : d.isFour || d.isSix
                            ? "bg-emerald-500 text-slate-950"
                            : "border border-slate-700 bg-slate-950 text-slate-200"
                      }`}
                    >
                      {label}
                    </span>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="text-sm font-semibold text-white">Live Ball-by-Ball Commentary</h2>
            <ul className="mt-4 divide-y divide-slate-800 text-xs">
              {snapshot.commentary.map((c) => (
                <li key={c.id} className="flex items-start gap-3 py-3">
                  <span className="min-w-12 rounded bg-slate-800 px-2 py-0.5 text-center font-mono text-[11px] text-emerald-300">
                    {c.overLabel ?? `#${c.sequenceNumber}`}
                  </span>
                  <span className={c.isHighlight ? "font-semibold text-white" : "text-slate-300"}>
                    {c.text}
                  </span>
                </li>
              ))}
              {snapshot.commentary.length === 0 ? (
                <li className="py-4 text-slate-500">No commentary events yet.</li>
              ) : null}
            </ul>
          </div>
        </div>
      ) : null}

      {/* Tab 2: Full Derived Scorecard */}
      {activeTab === "scorecard" && activeInnings ? (
        <div className="space-y-6">
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <tr>
                  <th className="px-4 py-3">Batter</th>
                  <th className="px-4 py-3">Dismissal</th>
                  <th className="px-4 py-3 text-right">R</th>
                  <th className="px-4 py-3 text-right">B</th>
                  <th className="px-4 py-3 text-right">4s</th>
                  <th className="px-4 py-3 text-right">6s</th>
                  <th className="px-4 py-3 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {activeInnings.battingScorecards.map((b) => {
                  const player = snapshot.players[b.playerId];
                  const sr =
                    b.ballsFaced > 0 ? ((b.runs / b.ballsFaced) * 100).toFixed(1) : "0.0";
                  return (
                    <tr key={b.playerId}>
                      <td className="px-4 py-2.5 font-medium text-white">
                        {player?.displayName ?? b.playerId}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400">{b.dismissalText}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-white">{b.runs}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">{b.ballsFaced}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">{b.fours}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">{b.sixes}</td>
                      <td className="px-4 py-2.5 text-right text-slate-400">{sr}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <tr>
                  <th className="px-4 py-3">Bowler</th>
                  <th className="px-4 py-3 text-right">O</th>
                  <th className="px-4 py-3 text-right">M</th>
                  <th className="px-4 py-3 text-right">R</th>
                  <th className="px-4 py-3 text-right">W</th>
                  <th className="px-4 py-3 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {activeInnings.bowlingScorecards.map((bw) => {
                  const player = snapshot.players[bw.playerId];
                  const oversNum = bw.legalBalls / snapshot.rules.ballsPerOver;
                  const econ = oversNum > 0 ? (bw.runsConceded / oversNum).toFixed(2) : "0.00";
                  return (
                    <tr key={bw.playerId}>
                      <td className="px-4 py-2.5 font-medium text-white">
                        {player?.displayName ?? bw.playerId}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {formatOvers(bw.legalBalls, snapshot.rules.ballsPerOver)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-300">{bw.maidens}</td>
                      <td className="px-4 py-2.5 text-right text-slate-300">
                        {bw.runsConceded}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-300">
                        {bw.wickets}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-400">{econ}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {activeInnings.fallOfWickets.length > 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs text-slate-300">
              <strong className="text-white">Fall of Wickets: </strong>
              {activeInnings.fallOfWickets
                .map((f) => {
                  const p = snapshot.players[f.dismissedPlayerId]?.displayName ?? "Batter";
                  const ov = formatOvers(
                    f.legalBallsAtFall,
                    snapshot.rules.ballsPerOver,
                  );
                  return `${f.wicketNumber}-${f.scoreAtFall} (${p}, ${ov} ov)`;
                })
                .join(" • ")}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Tab 3: Over-by-Over Analytics & Match Brief */}
      {activeTab === "analytics" ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
            <h2 className="text-sm font-semibold text-white">
              Runs per Over (Manhattan Chart)
            </h2>
            {overRuns.length > 0 ? (
              <div className="mt-6 flex h-48 items-end gap-3 overflow-x-auto border-b border-slate-800 pb-2">
                {overRuns.map((o) => {
                  const heightPct = Math.max(8, Math.round((o.runs / maxOverRuns) * 100));
                  return (
                    <div
                      key={o.over}
                      className="flex min-w-10 flex-1 flex-col items-center justify-end gap-1"
                    >
                      <span className="text-[11px] font-semibold text-emerald-300">
                        {o.runs}
                      </span>
                      <div
                        className="w-full max-w-8 rounded-t bg-emerald-500/80"
                        style={{ height: `${heightPct}%` }}
                      />
                      <span className="text-[10px] text-slate-500">Ov {o.over}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-4 text-xs text-slate-500">
                Over-by-over analytics populate as deliveries are recorded.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                {deterministicBrief.headline}
              </h2>
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                Read-Only Verified Stats
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-300">{deterministicBrief.matchSummary}</p>
            <p className="mt-1 text-xs font-medium text-amber-300">
              {deterministicBrief.winContext}
            </p>
            {deterministicBrief.momentumNotes.length > 0 ? (
              <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-slate-400">
                {deterministicBrief.momentumNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
