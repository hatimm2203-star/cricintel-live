"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Download,
  ExternalLink,
  History,
  Play,
  RefreshCw,
  Save,
  Undo2,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  NO_BALL_REASONS,
  SHOT_ZONES,
  type ExtraType,
  type WicketType,
} from "@/lib/scoring/engine";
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

  // Toss & Start Innings state
  const [tossWinner, setTossWinner] = useState(
    initialSnapshot.match.tossWinnerTeamId ?? initialSnapshot.match.homeTeamId,
  );
  const [tossDecision, setTossDecision] = useState<"bat" | "bowl">(
    initialSnapshot.match.tossDecision === "bowl" ? "bowl" : "bat",
  );
  const [openStriker, setOpenStriker] = useState(homePlayers[0]?.playerId ?? "");
  const [openNonStriker, setOpenNonStriker] = useState(
    homePlayers[1]?.playerId ?? homePlayers[0]?.playerId ?? "",
  );
  const [openBowler, setOpenBowler] = useState(awayPlayers[0]?.playerId ?? "");

  // Ball input state + Shot Zone + No-Ball Basis
  const [extraType, setExtraType] = useState<ExtraType>("none");
  const [extraRuns, setExtraRuns] = useState(1);
  const [noBallReason, setNoBallReason] = useState<string>(NO_BALL_REASONS[0]);
  const [shotZone, setShotZone] = useState<string>("");
  const [showWicketDrawer, setShowWicketDrawer] = useState(false);
  const [wicketType, setWicketType] = useState<WicketType>("bowled");
  const [nextBatterId, setNextBatterId] = useState("");
  const [nextBowlerId, setNextBowlerId] = useState("");
  const [corrections, setCorrections] = useState<CorrectionRecord[]>([]);

  // YouTube Broadcast Control state
  const [ytUrl, setYtUrl] = useState(initialSnapshot.match.youtubeLiveUrl ?? "");
  const [ytStatus, setYtStatus] = useState<"scheduled" | "live" | "ended">(
    (initialSnapshot.match.youtubeBroadcastStatus as "scheduled" | "live" | "ended") ||
      "scheduled",
  );
  const [savingBroadcast, setSavingBroadcast] = useState(false);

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

  const nextInningsNumber = displaySnapshot.innings.length + 1;
  const nextInningsHomeBats =
    nextInningsNumber === 1
      ? (tossWinner === displaySnapshot.match.homeTeamId && tossDecision === "bat") ||
        (tossWinner === displaySnapshot.match.awayTeamId && tossDecision === "bowl")
      : displaySnapshot.innings[0]?.bowlingTeamId === displaySnapshot.match.homeTeamId;

  const nextBattingTeamId = nextInningsHomeBats
    ? displaySnapshot.match.homeTeamId
    : displaySnapshot.match.awayTeamId;
  const nextBowlingTeamId = nextInningsHomeBats
    ? displaySnapshot.match.awayTeamId
    : displaySnapshot.match.homeTeamId;

  const nextBattingRoster = nextInningsHomeBats ? homePlayers : awayPlayers;
  const nextBowlingRoster = nextInningsHomeBats ? awayPlayers : homePlayers;

  const resolvedOpenStriker = nextBattingRoster.some((p) => p.playerId === openStriker)
    ? openStriker
    : (nextBattingRoster[0]?.playerId ?? "");
  const resolvedOpenNonStriker =
    nextBattingRoster.some((p) => p.playerId === openNonStriker) &&
    openNonStriker !== resolvedOpenStriker
      ? openNonStriker
      : (nextBattingRoster.find((p) => p.playerId !== resolvedOpenStriker)?.playerId ?? "");
  const resolvedOpenBowler = nextBowlingRoster.some((p) => p.playerId === openBowler)
    ? openBowler
    : (nextBowlingRoster[0]?.playerId ?? "");

  const canStartNextInnings =
    nextBattingRoster.length >= 2 &&
    nextBowlingRoster.length >= 1 &&
    Boolean(resolvedOpenStriker) &&
    Boolean(resolvedOpenNonStriker) &&
    resolvedOpenStriker !== resolvedOpenNonStriker &&
    Boolean(resolvedOpenBowler);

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
        setStatusMessage(`Synced ${result.syncedCount} delivery event(s) cleanly.`);
      }
    } finally {
      setSyncing(false);
    }
  }, [effectiveOnline, matchId, outbox]);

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
    if (!canStartNextInnings) {
      setErrorMessage(
        "Need at least 2 batters on the batting side and 1 bowler on the bowling side before starting.",
      );
      return;
    }

    const res = await fetch(`/api/matches/${matchId}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "start_innings",
        inningsNumber,
        battingTeamId: nextBattingTeamId,
        bowlingTeamId: nextBowlingTeamId,
        strikerId: resolvedOpenStriker,
        nonStrikerId: resolvedOpenNonStriker,
        bowlerId: resolvedOpenBowler,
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

  async function handleMatchStatusUpdate(
    nextStatus: "innings_break" | "rain_delay" | "live" | "abandoned" | "completed",
  ) {
    setErrorMessage(null);
    const res = await fetch(`/api/matches/${matchId}/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set_status",
        status: nextStatus,
      }),
    });
    const data = (await res.json()) as { snapshot?: MatchScorecardSnapshot; error?: string };
    if (!res.ok || !data.snapshot) {
      setErrorMessage(data.error ?? "Failed updating match status");
      return;
    }
    setServerSnapshot(data.snapshot);
    await outbox.saveSnapshot(matchId, data.snapshot);
    setStatusMessage(`Match status set to ${nextStatus.replace(/_/g, " ")}.`);
  }

  async function handleSaveBroadcast() {
    setSavingBroadcast(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/matches/${matchId}/broadcast`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          youtubeLiveUrl: ytUrl.trim() || null,
          youtubeBroadcastStatus: ytStatus,
        }),
      });
      const data = (await res.json()) as {
        snapshot?: MatchScorecardSnapshot;
        error?: string;
      };
      if (!res.ok || !data.snapshot) {
        setErrorMessage(data.error ?? "Unable to save YouTube broadcast");
        return;
      }
      setServerSnapshot(data.snapshot);
      setStatusMessage("Saved YouTube broadcast URL & status.");
    } finally {
      setSavingBroadcast(false);
    }
  }

  async function handleRecordBall(runsBatter: number) {
    if (!activeInnings) return;
    if (!activeInnings.strikerId || !activeInnings.nonStrikerId) {
      setErrorMessage("Select both striker and non-striker before scoring.");
      return;
    }
    const bowlerToUse = activeInnings.currentBowlerId || nextBowlerId;
    if (!bowlerToUse) {
      setErrorMessage("Select active bowler to start the over.");
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);

    const computedExtras = extraType === "none" ? 0 : Math.max(1, extraRuns);
    const computedBatRuns =
      extraType === "wide" ||
      extraType === "bye" ||
      extraType === "legbye" ||
      extraType === "penalty"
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
      shotZone: shotZone || null,
      noBallReason: extraType === "noball" ? (noBallReason.trim() || NO_BALL_REASONS[0]) : null,
      clientRecordedAt: new Date().toISOString(),
    };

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
  const latestComment = displaySnapshot.commentary[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Sticky Live Score & Sync Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                displaySnapshot.match.status === "live"
                  ? "bg-[#FEE2E2] text-[#DC2626]"
                  : "bg-slate-200 text-slate-700"
              }`}
            >
              {displaySnapshot.match.status === "live" ? "● LIVE" : displaySnapshot.match.status}
            </span>
            <span className="text-xs font-semibold text-slate-600">
              Match #{displaySnapshot.match.matchNumber} • {homeTeam?.shortCode ?? "HOME"} vs{" "}
              {awayTeam?.shortCode ?? "AWAY"}
            </span>
          </div>

          {activeInnings ? (
            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-extrabold tracking-tight text-[#0F172A]">
                {activeInnings.totalRuns} / {activeInnings.totalWickets}
              </span>
              <span className="text-sm font-semibold text-slate-600">
                {activeInnings.oversDisplay} / {activeInnings.maxOvers}.0 ov
              </span>
              {activeInnings.targetRuns ? (
                <span className="rounded bg-[#DCFCE7] px-2 py-0.5 text-xs font-semibold text-[#16A34A]">
                  Target {activeInnings.targetRuns}
                </span>
              ) : null}
              {activeInnings.isFreeHitNext ? (
                <span className="rounded bg-[#FEE2E2] px-2 py-0.5 text-xs font-bold text-[#DC2626]">
                  FREE HIT NEXT
                </span>
              ) : null}
            </div>
          ) : (
            <div className="mt-1 text-lg font-bold text-slate-600">Match Not Started</div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              effectiveOnline
                ? "bg-[#DCFCE7] text-[#16A34A]"
                : "bg-[#FEF3C7] text-[#D97706]"
            }`}
          >
            {effectiveOnline ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            {effectiveOnline ? "Online Synced" : `Offline (${pendingQueue.length} queued)`}
          </span>

          <button
            type="button"
            onClick={() => setSimulateOffline((v) => !v)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            {simulateOffline ? "Resume Network" : "Simulate Offline"}
          </button>

          {pendingQueue.length > 0 ? (
            <button
              type="button"
              disabled={!effectiveOnline || syncing}
              onClick={syncQueueNow}
              className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync ({pendingQueue.length})
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleUndoLastBall}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-[#FEE2E2] px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-100"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo Last Ball
          </button>

          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Backup
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div className="rounded-xl border border-red-200 bg-[#FEE2E2] p-3 text-xs font-medium text-[#DC2626]">
          {errorMessage}
        </div>
      ) : null}
      {statusMessage ? (
        <div className="rounded-xl border border-green-200 bg-[#DCFCE7] p-3 text-xs font-medium text-[#16A34A]">
          {statusMessage}
        </div>
      ) : null}

      {/* 409 Sequence Conflict Modal */}
      {conflict ? (
        <div className="rounded-xl border border-amber-300 bg-[#FEF3C7] p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#D97706]">
            <AlertTriangle className="h-4 w-4" />
            Sequence Conflict (Server Seq #{conflict.authoritativeSequenceNumber})
          </div>
          <p className="mt-1 text-xs text-[#0F172A]">
            Another device recorded ball #{conflict.authoritativeSequenceNumber} while offline (
            {conflict.message}). Choose how to reconcile {pendingQueue.length} local ball(s):
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleRebaseConflict(false)}
              className="rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white"
            >
              Rebase Queue onto Seq #{conflict.authoritativeSequenceNumber + 1}
            </button>
            <button
              type="button"
              onClick={() => handleRebaseConflict(true)}
              className="rounded-lg bg-[#DC2626] px-3.5 py-2 text-xs font-semibold text-white"
            >
              Discard Stale Head Ball &amp; Rebase
            </button>
          </div>
        </div>
      ) : null}

      {/* Pre-Match Toss & Start Innings */}
      {displaySnapshot.match.status !== "completed" &&
      displaySnapshot.match.status !== "abandoned" &&
      displaySnapshot.innings.length < 2 &&
      (!activeInnings || activeInnings.status === "completed") ? (
        <div
          className={`grid gap-5 ${
            displaySnapshot.innings.length === 0 ? "md:grid-cols-2" : "md:grid-cols-1"
          }`}
        >
          {displaySnapshot.innings.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
              <h2 className="text-sm font-bold text-[#0F172A]">1. Record Toss Decision</h2>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={tossWinner}
                  onChange={(e) => setTossWinner(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
                >
                  <option value="bat">Elected to Bat</option>
                  <option value="bowl">Elected to Bowl</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleToss}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
              >
                Save Toss
              </button>
            </div>
          ) : null}

          <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Play className="h-4 w-4 text-[#16A34A]" />
                {displaySnapshot.innings.length === 0 ? "2. " : ""}Start Innings{" "}
                {nextInningsNumber}
              </h2>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
                {(nextInningsHomeBats ? homeTeam?.shortCode : awayTeam?.shortCode) ?? "BAT"} batting
                {" • "}
                {(nextInningsHomeBats ? awayTeam?.shortCode : homeTeam?.shortCode) ?? "BOWL"}{" "}
                bowling
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={resolvedOpenStriker}
                onChange={(e) => setOpenStriker(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-[#0F172A]"
              >
                {nextBattingRoster.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Str: {p.displayName}
                  </option>
                ))}
              </select>
              <select
                value={resolvedOpenNonStriker}
                onChange={(e) => setOpenNonStriker(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-[#0F172A]"
              >
                {nextBattingRoster.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Non: {p.displayName}
                  </option>
                ))}
              </select>
              <select
                value={resolvedOpenBowler}
                onChange={(e) => setOpenBowler(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-[#0F172A]"
              >
                {nextBowlingRoster.map((p) => (
                  <option key={p.playerId} value={p.playerId}>
                    Bowl: {p.displayName}
                  </option>
                ))}
              </select>
            </div>
            {!canStartNextInnings ? (
              <p className="text-xs font-medium text-[#D97706]">
                Both squads need batters (min 2) and bowlers (min 1) in Match Setup before starting.
              </p>
            ) : null}
            <button
              type="button"
              disabled={!canStartNextInnings}
              onClick={() => handleStartInnings(nextInningsNumber)}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              Start Innings {nextInningsNumber}
            </button>
          </div>
        </div>
      ) : null}

      {/* Main 3-Col Layout: Scoring Pad + YouTube Broadcast */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Crease Strip */}
          {activeInnings ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border-2 border-[#16A34A]/40 bg-[#F0FDF4] p-3">
                <div className="text-[11px] font-bold uppercase text-[#16A34A]">Striker *</div>
                <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
                  {activeInnings.strikerId
                    ? allPlayersMap.get(activeInnings.strikerId) ?? "Batter"
                    : "Select batter"}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="text-[11px] font-bold uppercase text-slate-500">Non-Striker</div>
                <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
                  {activeInnings.nonStrikerId
                    ? allPlayersMap.get(activeInnings.nonStrikerId) ?? "Batter"
                    : "Select batter"}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="text-[11px] font-bold uppercase text-[#2563EB]">Active Bowler</div>
                <select
                  value={activeInnings.currentBowlerId ?? nextBowlerId}
                  onChange={(e) => handleAssignBowler(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-[#0F172A]"
                >
                  <option value="">Select bowler...</option>
                  {bowlingRoster.map((p) => (
                    <option key={p.playerId} value={p.playerId}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {/* One-Tap Scoring Pad + Shot Zones + No-Ball Basis */}
          {activeInnings && activeInnings.status === "in_progress" ? (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0F172A]">One-Tap Scoring Pad</h2>
                <button
                  type="button"
                  onClick={handleSwapStrike}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Swap Strike
                </button>
              </div>

              {/* Run Buttons */}
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {[0, 1, 2, 3, 4, 6].map((runs) => (
                  <button
                    key={runs}
                    type="button"
                    onClick={() => handleRecordBall(runs)}
                    className={`rounded-xl border py-3.5 text-lg font-extrabold transition ${
                      runs === 4
                        ? "border-green-300 bg-[#DCFCE7] text-[#16A34A] hover:bg-green-200"
                        : runs === 6
                          ? "border-amber-300 bg-[#FEF3C7] text-[#D97706] hover:bg-amber-200"
                          : "border-slate-200 bg-[#F8FAFC] text-[#0F172A] hover:border-[#2563EB] hover:bg-[#EFF6FF]"
                    }`}
                  >
                    {runs === 0 ? "0" : `${runs}`}
                  </button>
                ))}
              </div>

              {/* Extras + Wicket Row */}
              <div className="flex flex-wrap items-center gap-2">
                {(["none", "wide", "noball", "bye", "legbye", "penalty"] as ExtraType[]).map(
                  (type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setExtraType(type)}
                      className={`rounded-lg px-3 py-2 text-xs font-bold uppercase ${
                        extraType === type
                          ? type === "noball"
                            ? "border-2 border-[#D97706] bg-[#FEF3C7] text-[#D97706]"
                            : "bg-[#2563EB] text-white"
                          : "border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50"
                      }`}
                    >
                      {type === "noball" ? "No Ball" : type}
                    </button>
                  ),
                )}

                {extraType !== "none" ? (
                  <input
                    type="number"
                    min={1}
                    max={10}
                    aria-label="Extra runs"
                    value={extraRuns}
                    onChange={(e) => setExtraRuns(Number(e.target.value))}
                    className="w-16 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F172A]"
                  />
                ) : null}

                <button
                  type="button"
                  onClick={() => setShowWicketDrawer((v) => !v)}
                  className={`ml-auto rounded-lg px-3.5 py-2 text-xs font-bold ${
                    showWicketDrawer
                      ? "bg-[#DC2626] text-white"
                      : "border border-red-200 bg-[#FEE2E2] text-[#DC2626] hover:bg-red-100"
                  }`}
                >
                  {showWicketDrawer ? "Wicket Active" : "WICKET"}
                </button>
              </div>

              {/* No-Ball Basis Selector (shown when No Ball is active) */}
              {extraType === "noball" ? (
                <div className="rounded-xl border border-amber-300 bg-[#FFFBEB] p-3.5">
                  <div className="text-xs font-bold text-[#D97706]">
                    On what basis was the No-Ball called? (AI includes this live in commentary)
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {NO_BALL_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => setNoBallReason(reason)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          noBallReason === reason
                            ? "border-[#2563EB] bg-[#DBEAFE] text-[#2563EB]"
                            : "border-amber-300 bg-white text-[#0F172A]"
                        }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Wicket Details Drawer */}
              {showWicketDrawer ? (
                <div className="grid gap-3 rounded-xl border border-red-200 bg-[#FEF2F2] p-3.5 sm:grid-cols-2">
                  <select
                    value={wicketType}
                    onChange={(e) => setWicketType(e.target.value as WicketType)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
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
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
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

              {/* Shot Placement / Wagon Wheel Zone Picker */}
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A]">
                    Where Was Ball Hit? (Shot Zone for Wagon Wheel &amp; Live AI Commentary)
                  </span>
                  {shotZone ? (
                    <button
                      type="button"
                      onClick={() => setShotZone("")}
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                    >
                      Zone: {shotZone} (Clear)
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">Optional</span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                  {SHOT_ZONES.map((zone) => (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => setShotZone((cur) => (cur === zone ? "" : zone))}
                      className={`rounded-lg border px-2 py-1.5 text-xs transition ${
                        shotZone === zone
                          ? "border-[#2563EB] bg-[#DBEAFE] font-bold text-[#2563EB]"
                          : "border-slate-200 bg-white font-medium text-[#0F172A] hover:border-slate-300"
                      }`}
                    >
                      {zone}
                    </button>
                  ))}
                </div>
              </div>

              {/* Latest Commentary Feed Strip */}
              {latestComment ? (
                <div className="rounded-xl border border-green-200 bg-[#F0FDF4] p-3 text-xs">
                  <span className="font-bold text-[#16A34A]">Latest Commentary:</span>{" "}
                  <span className="text-[#0F172A]">{latestComment.text}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Right Column: YouTube Live Broadcast + Match Controls */}
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A]">YouTube Live Broadcast</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                  ytStatus === "live"
                    ? "bg-[#FEE2E2] text-[#DC2626]"
                    : ytStatus === "scheduled"
                      ? "bg-[#FEF3C7] text-[#D97706]"
                      : "bg-slate-200 text-slate-700"
                }`}
              >
                {ytStatus}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Save the official YouTube Live link for future public broadcast playback.
            </p>

            <div className="mt-3 space-y-3">
              <input
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {(["scheduled", "live", "ended"] as const).map((statusOpt) => (
                  <button
                    key={statusOpt}
                    type="button"
                    onClick={() => setYtStatus(statusOpt)}
                    className={`rounded-lg border py-1.5 text-xs font-semibold capitalize ${
                      ytStatus === statusOpt
                        ? "border-[#2563EB] bg-[#DBEAFE] text-[#2563EB]"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    {statusOpt}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={savingBroadcast}
                  onClick={handleSaveBroadcast}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingBroadcast ? "Saving..." : "Save Broadcast"}
                </button>
                {ytUrl ? (
                  <a
                    href={ytUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Match State Controls
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleMatchStatusUpdate("rain_delay")}
                className="rounded-lg border border-amber-200 bg-[#FEF3C7] py-2 text-xs font-semibold text-[#D97706]"
              >
                Rain Delay
              </button>
              <button
                type="button"
                onClick={() => handleMatchStatusUpdate("innings_break")}
                className="rounded-lg border border-slate-200 bg-[#F8FAFC] py-2 text-xs font-semibold text-[#0F172A]"
              >
                Innings Break
              </button>
            </div>
            <button
              type="button"
              onClick={() => handleMatchStatusUpdate("live")}
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] py-2 text-xs font-semibold text-[#0F172A]"
            >
              Resume Live Play
            </button>
            <button
              type="button"
              onClick={() => handleMatchStatusUpdate("completed")}
              className="w-full rounded-lg bg-[#16A34A] py-2 text-xs font-semibold text-white hover:bg-green-700"
            >
              Finalize Official Result
            </button>
          </div>
        </div>
      </div>

      {/* Correction Audit Trail */}
      <section className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <History className="h-4 w-4 text-[#2563EB]" />
            Correction &amp; Undo Audit History
          </h2>
          <button
            type="button"
            onClick={refreshCorrections}
            className="text-xs font-semibold text-[#2563EB] hover:underline"
          >
            Refresh audit log
          </button>
        </div>
        <ul className="mt-3 divide-y divide-slate-200 text-xs text-slate-600">
          {corrections.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2">
              <span>
                <strong className="text-[#0F172A]">{c.actionType}</strong> — {c.reason}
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
