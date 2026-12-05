"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Wifi,
  WifiOff,
  RefreshCw,
  Undo2,
  Download,
  AlertTriangle,
  ArrowLeftRight,
  Play,
  History,
  ExternalLink,
} from "lucide-react";
import type { ExtraType, WicketType } from "@/lib/scoring/engine";
import type { MatchScorecardSnapshot } from "@/lib/scoring/service";
import {
  createIndexedDbOutbox,
  type QueuedDeliveryItem,
} from "@/lib/offline/outbox";
import {
  applyPendingDeliveriesOptimistically,
  drainOfflineOutbox,
  rebaseOutboxFromSequence,
  type SyncConflictInfo,
} from "@/lib/offline/sync-manager";

export interface SquadPlayerOption {
  teamId: string;
  playerId: string;
  displayName: string;
  playingRole: string;
}

interface CorrectionRecord {
  id: string;
  actionType: string;
  reason: string;
  createdAt: string;
}

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerOnlineSnapshot() {
  return true;
}

export function ScorerDeskClient({
  initialSnapshot,
  homePlayers,
  awayPlayers,
}: {
  initialSnapshot: MatchScorecardSnapshot;
  homePlayers: SquadPlayerOption[];
  awayPlayers: SquadPlayerOption[];
}) {
  const outbox = useMemo(() => createIndexedDbOutbox(), []);
  const matchId = initialSnapshot.match.id;

  const [serverSnapshot, setServerSnapshot] =
    useState<MatchScorecardSnapshot>(initialSnapshot);
  const [pendingQueue, setPendingQueue] = useState<QueuedDeliveryItem[]>([]);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot,
  );
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [conflict, setConflict] = useState<SyncConflictInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Toss & Start Innings form state
  const [tossWinner, setTossWinner] = useState(initialSnapshot.match.homeTeamId);
  const [tossDecision, setTossDecision] = useState<"bat" | "bowl">("bat");
  const [openStriker, setOpenStriker] = useState(homePlayers[0]?.playerId ?? "");
  const [openNonStriker, setOpenNonStriker] = useState(
    homePlayers[1]?.playerId ?? homePlayers[0]?.playerId ?? "",
  );
  const [openBowler, setOpenBowler] = useState(awayPlayers[0]?.playerId ?? "");

  // Ball input state
  const [extraType, setExtraType] = useState<ExtraType>("none");
  const [extraRuns, setExtraRuns] = useState(1);
  const [showWicketDrawer, setShowWicketDrawer] = useState(false);
  const [wicketType, setWicketType] = useState<WicketType>("bowled");
  const [nextBatterId, setNextBatterId] = useState("");
  const [nextBowlerId, setNextBowlerId] = useState("");
  const [corrections, setCorrections] = useState<CorrectionRecord[]>([]);

  const effectiveOnline = isOnline && !simulateOffline;

  const displaySnapshot = useMemo(
    () => applyPendingDeliveriesOptimistically(serverSnapshot, pendingQueue),
    [serverSnapshot, pendingQueue],
  );

  const activeInnings = useMemo(
    () =>
      displaySnapshot.innings.find(
        (i) => i.inningsNumber === displaySnapshot.match.currentInningsNumber,
      ) ?? displaySnapshot.innings[displaySnapshot.innings.length - 1],
    [displaySnapshot],
  );

  const allPlayersMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of [...homePlayers, ...awayPlayers]) {
      map.set(p.playerId, p.displayName);
    }
    for (const [id, p] of Object.entries(displaySnapshot.players)) {
      map.set(id, p.displayName);
    }
    return map;
  }, [homePlayers, awayPlayers, displaySnapshot.players]);

  const battingRoster = useMemo(() => {
    if (!activeInnings) return homePlayers;
    return activeInnings.battingTeamId === displaySnapshot.match.homeTeamId
      ? homePlayers
      : awayPlayers;
  }, [activeInnings, displaySnapshot.match.homeTeamId, homePlayers, awayPlayers]);

  const bowlingRoster = useMemo(() => {
    if (!activeInnings) return awayPlayers;
    return activeInnings.bowlingTeamId === displaySnapshot.match.homeTeamId
      ? homePlayers
      : awayPlayers;
  }, [activeInnings, displaySnapshot.match.homeTeamId, homePlayers, awayPlayers]);

  const syncQueueNow = useCallback(async () => {
    if (!effectiveOnline) return;
    setSyncing(true);
    setErrorMessage(null);
    try {
      const result = await drainOfflineOutbox({ matchId, outbox });
      const remaining = await outbox.listPendingDeliveries(matchId);
      setPendingQueue(remaining);

      if (result.latestSnapshot) {
        setServerSnapshot(result.latestSnapshot);
      }
      if (result.conflict) {
        setConflict(result.conflict);
      } else if (result.networkError) {
        setErrorMessage(`Sync paused: ${result.networkError}`);
      } else if (result.syncedCount > 0) {
        setStatusMessage(`Synced ${result.syncedCount} offline ball(s) to Neon.`);
      }
    } finally {
      setSyncing(false);
    }
  }, [effectiveOnline, matchId, outbox]);

  // Register Service Worker + hydrate IndexedDB cached snapshot & pending outbox on boot
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    let cancelled = false;
    const hydrate = async () => {
      await outbox.saveSnapshot(matchId, initialSnapshot);
      const pending = await outbox.listPendingDeliveries(matchId);
      if (!cancelled) {
        setPendingQueue(pending);
      }
    };
    hydrate().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [initialSnapshot, matchId, outbox]);

  // Auto-drain outbox asynchronously whenever network connectivity returns
  useEffect(() => {
    if (!effectiveOnline || pendingQueue.length === 0 || conflict || syncing) {
      return;
    }
    const timer = window.setTimeout(() => {
      void syncQueueNow();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [effectiveOnline, pendingQueue.length, conflict, syncing, syncQueueNow]);

  async function refreshCorrections() {
    const res = await fetch(`/api/matches/${matchId}/corrections`);
    if (res.ok) {
      const data = (await res.json()) as { corrections: CorrectionRecord[] };
      setCorrections(data.corrections);
    }
  }

  async function handleToss() {
    setErrorMessage(null);
    const res = await fetch(`/api/matches/${matchId}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "record_toss",
        tossWinnerTeamId: tossWinner,
        tossDecision,
      }),
    });
    const data = (await res.json()) as { snapshot?: MatchScorecardSnapshot; error?: string };
    if (!res.ok || !data.snapshot) {
      setErrorMessage(data.error ?? "Failed to record toss");
      return;
    }
    setServerSnapshot(data.snapshot);
    await outbox.saveSnapshot(matchId, data.snapshot);
    setStatusMessage("Toss recorded.");
  }

  async function handleStartInnings(inningsNumber: number) {
    setErrorMessage(null);
    const homeBats =
      inningsNumber === 1
        ? (tossWinner === displaySnapshot.match.homeTeamId && tossDecision === "bat") ||
          (tossWinner === displaySnapshot.match.awayTeamId && tossDecision === "bowl")
        : displaySnapshot.innings[0]?.bowlingTeamId === displaySnapshot.match.homeTeamId;

    const battingTeamId = homeBats
      ? displaySnapshot.match.homeTeamId
      : displaySnapshot.match.awayTeamId;
    const bowlingTeamId = homeBats
      ? displaySnapshot.match.awayTeamId
      : displaySnapshot.match.homeTeamId;

    const batList = homeBats ? homePlayers : awayPlayers;
    const bowlList = homeBats ? awayPlayers : homePlayers;

    const res = await fetch(`/api/matches/${matchId}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "start_innings",
        inningsNumber,
        battingTeamId,
        bowlingTeamId,
        strikerId: openStriker || batList[0]?.playerId,
        nonStrikerId: openNonStriker || batList[1]?.playerId,
        bowlerId: openBowler || bowlList[0]?.playerId,
      }),
    });
    const data = (await res.json()) as { snapshot?: MatchScorecardSnapshot; error?: string };
    if (!res.ok || !data.snapshot) {
      setErrorMessage(data.error ?? "Unable to start innings");
      return;
    }
    setServerSnapshot(data.snapshot);
    await outbox.saveSnapshot(matchId, data.snapshot);
    setStatusMessage(`Innings ${inningsNumber} is live.`);
  }

  async function handleRecordBall(runsBatter: number) {
    if (!activeInnings) return;
    if (!activeInnings.strikerId || !activeInnings.nonStrikerId) {
      setErrorMessage("Select both striker and non-striker before scoring.");
      return;
    }
    const bowlerToUse = activeInnings.currentBowlerId || nextBowlerId;
    if (!bowlerToUse) {
      setErrorMessage("Select current bowler to start the over.");
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);

    const computedExtras =
      extraType === "none" ? 0 : Math.max(1, extraRuns);
    const computedBatRuns =
      extraType === "wide" || extraType === "bye" || extraType === "legbye" || extraType === "penalty"
        ? 0
        : runsBatter;

    const item: QueuedDeliveryItem = {
      idempotencyKey: crypto.randomUUID(),
      matchId,
      inningsId: activeInnings.id,
      expectedSequenceNumber: activeInnings.lastSequenceNumber + 1,
      strikerId: activeInnings.strikerId,
      nonStrikerId: activeInnings.nonStrikerId,
      bowlerId: bowlerToUse,
      runsBatter: computedBatRuns,
      extraType,
      runsExtras: computedExtras,
      isWicket: showWicketDrawer,
      wicketType: showWicketDrawer ? wicketType : "none",
      dismissedPlayerId: showWicketDrawer ? activeInnings.strikerId : null,
      fielderId: null,
      nextBatterId: showWicketDrawer && nextBatterId ? nextBatterId : null,
      clientRecordedAt: new Date().toISOString(),
    };

    // Always append to IndexedDB outbox BEFORE network call so crash/drop loses zero balls
    await outbox.enqueueDelivery(item);
    const nextPending = await outbox.listPendingDeliveries(matchId);
    setPendingQueue(nextPending);
    setExtraType("none");
    setShowWicketDrawer(false);
    setNextBatterId("");
    setNextBowlerId("");

    if (effectiveOnline && !conflict) {
      await syncQueueNow();
    } else {
      setStatusMessage(
        `Queued ball #${item.expectedSequenceNumber} offline (${nextPending.length} pending sync).`,
      );
    }
  }

  async function handleSwapStrike() {
    if (!activeInnings) return;
    const res = await fetch(`/api/matches/${matchId}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set_crease",
        inningsId: activeInnings.id,
        swapStrike: true,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { snapshot: MatchScorecardSnapshot };
      setServerSnapshot(data.snapshot);
    }
  }

  async function handleAssignBowler(bowlerId: string) {
    setNextBowlerId(bowlerId);
    if (!activeInnings || !effectiveOnline) return;
    const res = await fetch(`/api/matches/${matchId}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set_crease",
        inningsId: activeInnings.id,
        bowlerId,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { snapshot: MatchScorecardSnapshot };
      setServerSnapshot(data.snapshot);
    }
  }

  async function handleUndoLastBall() {
    if (!activeInnings) return;
    if (pendingQueue.length > 0) {
      const last = pendingQueue[pendingQueue.length - 1]!;
      await outbox.removeDelivery(last.idempotencyKey);
      setPendingQueue(await outbox.listPendingDeliveries(matchId));
      setStatusMessage("Removed unsynced offline ball from local queue.");
      return;
    }

    const res = await fetch(`/api/matches/${matchId}/corrections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actionType: "undo_latest",
        inningsId: activeInnings.id,
        reason: "Scorer undo latest delivery",
      }),
    });
    const data = (await res.json()) as { snapshot?: MatchScorecardSnapshot; error?: string };
    if (!res.ok || !data.snapshot) {
      setErrorMessage(data.error ?? "Undo failed");
      return;
    }
    setServerSnapshot(data.snapshot);
    await outbox.saveSnapshot(matchId, data.snapshot);
    setStatusMessage("Latest delivery undone and scorecard rebuilt.");
    await refreshCorrections();
  }

  async function handleRebaseConflict(discardFirst: boolean) {
    if (!conflict) return;
    await rebaseOutboxFromSequence({
      matchId,
      outbox,
      inningsId: conflict.conflictingItem.inningsId,
      authoritativeSequenceNumber: conflict.authoritativeSequenceNumber,
      discardFirst,
    });
    setServerSnapshot(conflict.serverSnapshot);
    setConflict(null);
    setPendingQueue(await outbox.listPendingDeliveries(matchId));
    await syncQueueNow();
  }

  function handleDownloadBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      authoritativeSnapshot: serverSnapshot,
      pendingOutbox: pendingQueue,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `cricintel-match-${matchId.slice(0, 8)}-backup.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const homeTeam = displaySnapshot.teams[displaySnapshot.match.homeTeamId];
  const awayTeam = displaySnapshot.teams[displaySnapshot.match.awayTeamId];

  return (
    <div className="space-y-6">
      {/* Top Connectivity & Sync Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              effectiveOnline
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {effectiveOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {effectiveOnline ? "Online — Live Neon Sync" : "Offline — IndexedDB Outbox Active"}
          </span>

          <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
            Pending Sync: <strong>{pendingQueue.length}</strong>
          </span>

          <button
            type="button"
            onClick={() => setSimulateOffline((v) => !v)}
            className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            {simulateOffline ? "Resume Network" : "Simulate Offline"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/matches/${matchId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Watch Live Page
          </a>
          <button
            type="button"
            disabled={!effectiveOnline || pendingQueue.length === 0 || syncing}
            onClick={syncQueueNow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            Sync Queue
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Backup JSON
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {errorMessage}
        </div>
      ) : null}
      {statusMessage ? (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          {statusMessage}
        </div>
      ) : null}

      {/* 409 Sequence Conflict Reconciliation Modal */}
      {conflict ? (
        <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
            <AlertTriangle className="h-4 w-4" />
            Sequence Conflict Detected (Server Seq #{conflict.authoritativeSequenceNumber})
          </div>
          <p className="mt-2 text-xs text-amber-100/90">
            Another scorer device recorded ball #{conflict.authoritativeSequenceNumber} while
            you were offline ({conflict.message}). Choose how to reconcile your{" "}
            {pendingQueue.length} local queued ball(s):
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => handleRebaseConflict(false)}
              className="rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300"
            >
              Rebase Local Queue onto Seq #{conflict.authoritativeSequenceNumber + 1}
            </button>
            <button
              type="button"
              onClick={() => handleRebaseConflict(true)}
              className="rounded-lg border border-rose-400/50 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              Discard Stale Head Ball & Rebase Rest
            </button>
          </div>
        </div>
      ) : null}

      {/* Live Score Banner */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-wider text-slate-400">
              {homeTeam?.shortCode ?? "HOME"} vs {awayTeam?.shortCode ?? "AWAY"} •{" "}
              {displaySnapshot.match.status}
            </div>
            {activeInnings ? (
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-4xl font-extrabold text-white">
                  {activeInnings.totalRuns}/{activeInnings.totalWickets}
                </span>
                <span className="text-lg font-medium text-emerald-400">
                  ({activeInnings.oversDisplay} ov)
                </span>
                {activeInnings.targetRuns ? (
                  <span className="text-xs text-amber-300">
                    Target {activeInnings.targetRuns}
                  </span>
                ) : null}
                {activeInnings.isFreeHitNext ? (
                  <span className="rounded bg-rose-500/20 px-2 py-0.5 text-xs font-bold text-rose-300">
                    FREE HIT
                  </span>
                ) : null}
              </div>
            ) : (
              <div className="mt-2 text-xl font-bold text-slate-300">Match Not Started</div>
            )}
          </div>

          {activeInnings ? (
            <div className="space-y-1 text-right text-xs text-slate-300">
              <div>
                Striker:{" "}
                <strong className="text-white">
                  {activeInnings.strikerId
                    ? allPlayersMap.get(activeInnings.strikerId) ?? "Batter"
                    : "Select batter"}
                </strong>
              </div>
              <div>
                Non-Striker:{" "}
                <strong className="text-slate-200">
                  {activeInnings.nonStrikerId
                    ? allPlayersMap.get(activeInnings.nonStrikerId) ?? "Batter"
                    : "Select batter"}
                </strong>
              </div>
              <div>
                Bowler:{" "}
                <strong className="text-emerald-300">
                  {activeInnings.currentBowlerId
                    ? allPlayersMap.get(activeInnings.currentBowlerId) ?? "Bowler"
                    : "Select next bowler"}
                </strong>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Pre-Match Toss & Innings Launch Controls */}
      {!activeInnings || activeInnings.status === "completed" ? (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="text-sm font-semibold text-white">1. Toss Decision</h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={tossWinner}
                onChange={(e) => setTossWinner(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value={displaySnapshot.match.homeTeamId}>
                  {homeTeam?.name ?? "Home"}
                </option>
                <option value={displaySnapshot.match.awayTeamId}>
                  {awayTeam?.name ?? "Away"}
                </option>
              </select>
              <select
                value={tossDecision}
                onChange={(e) => setTossDecision(e.target.value as "bat" | "bowl")}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="bat">Elected to Bat</option>
                <option value="bowl">Elected to Bowl</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleToss}
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
            >
              Save Toss
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Play className="h-4 w-4 text-emerald-400" />
              2. Start Innings {displaySnapshot.innings.length + 1}
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={openStriker}
                onChange={(e) => setOpenStriker(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
              >
                {[...homePlayers, ...awayPlayers].map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Str: {p.displayName}
                  </option>
                ))}
              </select>
              <select
                value={openNonStriker}
                onChange={(e) => setOpenNonStriker(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
              >
                {[...homePlayers, ...awayPlayers].map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Non: {p.displayName}
                  </option>
                ))}
              </select>
              <select
                value={openBowler}
                onChange={(e) => setOpenBowler(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
              >
                {[...awayPlayers, ...homePlayers].map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Bowl: {p.displayName}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => handleStartInnings(displaySnapshot.innings.length + 1)}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Start Innings {displaySnapshot.innings.length + 1}
            </button>
          </div>
        </div>
      ) : null}

      {/* Ball-by-Ball Scoring Pad */}
      {activeInnings && activeInnings.status === "in_progress" ? (
        <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeInnings.currentBowlerId ?? nextBowlerId}
                onChange={(e) => handleAssignBowler(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              >
                <option value="">Select active bowler...</option>
                {bowlingRoster.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Bowler: {p.displayName}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleSwapStrike}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Swap Strike
              </button>
            </div>

            <button
              type="button"
              onClick={handleUndoLastBall}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo Last Ball
            </button>
          </div>

          {/* Extras Selector */}
          <div className="flex flex-wrap items-center gap-2">
            {(["none", "wide", "noball", "bye", "legbye", "penalty"] as ExtraType[]).map(
              (type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setExtraType(type)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium uppercase ${
                    extraType === type
                      ? "bg-amber-400 text-slate-950"
                      : "border border-slate-700 bg-slate-950 text-slate-300"
                  }`}
                >
                  {type}
                </button>
              ),
            )}
            {extraType !== "none" ? (
              <input
                type="number"
                min={1}
                max={10}
                value={extraRuns}
                onChange={(e) => setExtraRuns(Number(e.target.value))}
                className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            ) : null}

            <button
              type="button"
              onClick={() => setShowWicketDrawer((v) => !v)}
              className={`ml-auto rounded-lg px-3 py-1.5 text-xs font-semibold ${
                showWicketDrawer
                  ? "bg-rose-500 text-white"
                  : "border border-rose-500/40 text-rose-300 hover:bg-rose-500/15"
              }`}
            >
              {showWicketDrawer ? "Wicket Active" : "+ Wicket"}
            </button>
          </div>

          {showWicketDrawer ? (
            <div className="grid gap-3 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 sm:grid-cols-2">
              <select
                value={wicketType}
                onChange={(e) => setWicketType(e.target.value as WicketType)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="bowled">Bowled</option>
                <option value="caught">Caught</option>
                <option value="lbw">LBW</option>
                <option value="run_out">Run Out</option>
                <option value="stumped">Stumped</option>
                <option value="hit_wicket">Hit Wicket</option>
                <option value="retired_hurt">Retired Hurt</option>
              </select>

              <select
                value={nextBatterId}
                onChange={(e) => setNextBatterId(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Select incoming batter...</option>
                {battingRoster.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Next: {p.displayName}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {/* Primary Scoring Keypad */}
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {[0, 1, 2, 3, 4, 6].map((runs) => (
              <button
                key={runs}
                type="button"
                onClick={() => handleRecordBall(runs)}
                className={`rounded-xl py-4 text-lg font-extrabold transition ${
                  runs === 4 || runs === 6
                    ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                    : "border border-slate-700 bg-slate-950 text-white hover:border-emerald-500/60 hover:bg-slate-800"
                }`}
              >
                {runs === 0 ? "DOT (0)" : `${runs}`}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Correction Audit Trail */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <History className="h-4 w-4 text-emerald-400" />
            Correction & Undo Audit History
          </h2>
          <button
            type="button"
            onClick={refreshCorrections}
            className="text-xs text-emerald-400 hover:text-emerald-300"
          >
            Refresh audit log
          </button>
        </div>
        <ul className="mt-3 divide-y divide-slate-800 text-xs text-slate-400">
          {corrections.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2">
              <span>
                <strong className="text-slate-200">{c.actionType}</strong> — {c.reason}
              </span>
              <span>{new Date(c.createdAt).toLocaleTimeString()}</span>
            </li>
          ))}
          {corrections.length === 0 ? (
            <li className="py-2 text-slate-500">No corrections recorded in this session.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
