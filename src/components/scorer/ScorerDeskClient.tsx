"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Ably from "ably";
import {
  AlertTriangle,
  ArrowLeftRight,
  Download,
  ExternalLink,
  History,
  Pencil,
  Play,
  RefreshCw,
  Save,
  Undo2,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  formatOvers,
  NO_BALL_REASONS,
  SHOT_ZONES,
  type ExtraType,
  type WicketType,
} from "@/lib/scoring/engine";
import type { MatchRealtimePayload } from "@/lib/realtime/ably";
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

const FREE_HIT_LEGAL_WICKETS = new Set<WicketType>([
  "run_out",
  "retired_hurt",
  "retired_out",
  "obstructing_field",
]);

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
  const [editingDeliveryId, setEditingDeliveryId] = useState<string | null>(null);
  const [editRunsBatter, setEditRunsBatter] = useState(0);
  const [editExtraType, setEditExtraType] = useState<ExtraType>("none");
  const [editRunsExtras, setEditRunsExtras] = useState(0);
  const [editIsWicket, setEditIsWicket] = useState(false);
  const [editReason, setEditReason] = useState("Scorer ball correction");
  const [savingEdit, setSavingEdit] = useState(false);
  const [liveTransport, setLiveTransport] = useState<"idle" | "ably" | "polling">("idle");
  const [syncPaused, setSyncPaused] = useState(false);
  const lastSeqRef = useRef<number>(-1);
  const lastRunsRef = useRef<number>(0);
  const lastStatusRef = useRef<string>(initialSnapshot.match.status);
  const syncInFlightRef = useRef(false);
  const resyncRequestedRef = useRef(false);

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

  const syncQueueNow = useCallback(
    async (forceRetry = false) => {
      if (!effectiveOnline) return;
      if (syncInFlightRef.current) {
        resyncRequestedRef.current = true;
        return;
      }
      if (forceRetry) {
        setSyncPaused(false);
      }
      syncInFlightRef.current = true;
      setSyncing(true);
      setErrorMessage(null);
      try {
        let shouldContinue = false;
        do {
          resyncRequestedRef.current = false;
          const result = await drainOfflineOutbox({ matchId, outbox });
          const remaining = await outbox.listPendingDeliveries(matchId);
          setPendingQueue(remaining);

          if (result.latestSnapshot) {
            setServerSnapshot(result.latestSnapshot);
          }
          if (result.conflict) {
            setConflict(result.conflict);
            shouldContinue = false;
          } else if (result.networkError) {
            setErrorMessage(`Sync paused: ${result.networkError}`);
            setSyncPaused(true);
            shouldContinue = false;
          } else {
            setSyncPaused(false);
            if (result.syncedCount > 0) {
              setStatusMessage(`Synced ${result.syncedCount} delivery event(s) cleanly.`);
            }
            shouldContinue = resyncRequestedRef.current && remaining.length > 0;
          }
        } while (shouldContinue);
      } finally {
        syncInFlightRef.current = false;
        setSyncing(false);
      }
    },
    [effectiveOnline, matchId, outbox],
  );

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
    if (!effectiveOnline || pendingQueue.length === 0 || conflict || syncing || syncPaused) {
      return;
    }
    const timer = window.setTimeout(() => {
      void syncQueueNow();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [effectiveOnline, pendingQueue.length, conflict, syncing, syncPaused, syncQueueNow]);

  useEffect(() => {
    const serverActive =
      serverSnapshot.innings.find(
        (i) => i.inningsNumber === serverSnapshot.match.currentInningsNumber,
      ) ?? serverSnapshot.innings[serverSnapshot.innings.length - 1];
    lastSeqRef.current = serverActive ? serverActive.lastSequenceNumber : -1;
    lastRunsRef.current = serverActive?.totalRuns ?? 0;
    lastStatusRef.current = serverSnapshot.match.status;
  }, [serverSnapshot.innings, serverSnapshot.match.currentInningsNumber, serverSnapshot.match.status]);

  useEffect(() => {
    if (!effectiveOnline || pendingQueue.length > 0 || conflict || syncing) {
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    let ablyClient: Ably.Realtime | null = null;

    const startPolling = () => {
      if (cancelled || pollTimer !== null) return;
      setLiveTransport("polling");
      pollTimer = window.setInterval(async () => {
        try {
          const res = await fetch(
            `/api/matches/${matchId}/live?sinceSeq=${lastSeqRef.current}&sinceRuns=${lastRunsRef.current}&sinceStatus=${encodeURIComponent(lastStatusRef.current)}`,
          );
          if (!res.ok) return;
          const data = (await res.json()) as {
            snapshot?: MatchScorecardSnapshot;
            hasChanges?: boolean;
          };
          if (data.snapshot && data.hasChanges !== false && !cancelled) {
            setServerSnapshot(data.snapshot);
            await outbox.saveSnapshot(matchId, data.snapshot);
          }
        } catch {
          // ignore transient background poll errors
        }
      }, 2500);
    };

    const connectRealtime = async () => {
      try {
        const probe = await fetch(`/api/realtime/token?matchId=${matchId}&scope=live`);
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
          if (!cancelled) setLiveTransport("ably");
        });
        ablyClient.connection.on("failed", () => {
          startPolling();
        });

        const channel = ablyClient.channels.get(`match:${matchId}:live`);
        channel.subscribe((msg) => {
          const payload = msg.data as MatchRealtimePayload | undefined;
          if (payload?.snapshot && !cancelled) {
            setServerSnapshot(payload.snapshot);
            void outbox.saveSnapshot(matchId, payload.snapshot);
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
      if (ablyClient) ablyClient.close();
    };
  }, [effectiveOnline, pendingQueue.length, conflict, syncing, matchId, outbox]);

  const refreshCorrections = useCallback(async () => {
    const res = await fetch(`/api/matches/${matchId}/corrections`);
    if (res.ok) {
      const data = (await res.json()) as { corrections: CorrectionRecord[] };
      setCorrections(data.corrections);
    }
  }, [matchId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/matches/${matchId}/corrections`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { corrections: CorrectionRecord[] };
        if (!cancelled) {
          setCorrections(data.corrections);
        }
      } catch {
        // ignore initial audit fetch errors
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [matchId]);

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

    const effectiveWicketType =
      showWicketDrawer &&
      activeInnings.isFreeHitNext &&
      !FREE_HIT_LEGAL_WICKETS.has(wicketType)
        ? "run_out"
        : wicketType;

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
      wicketType: showWicketDrawer ? effectiveWicketType : "none",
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
      await syncQueueNow(true);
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
      setSyncPaused(false);
      setErrorMessage(null);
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

  async function handleSaveDeliveryEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeInnings || !editingDeliveryId) return;
    setSavingEdit(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/matches/${matchId}/corrections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionType: "edit_delivery",
          inningsId: activeInnings.id,
          targetDeliveryId: editingDeliveryId,
          reason: editReason.trim() || "Scorer ball correction",
          patch: {
            runsBatter: Number(editRunsBatter),
            extraType: editExtraType,
            runsExtras: editExtraType === "none" ? 0 : Math.max(1, Number(editRunsExtras)),
            isWicket: editIsWicket,
            wicketType: editIsWicket ? "bowled" : "none",
          },
        }),
      });
      const data = (await res.json()) as { snapshot?: MatchScorecardSnapshot; error?: string };
      if (!res.ok || !data.snapshot) {
        setErrorMessage(data.error ?? "Delivery correction failed");
        return;
      }
      setServerSnapshot(data.snapshot);
      await outbox.saveSnapshot(matchId, data.snapshot);
      setEditingDeliveryId(null);
      setStatusMessage("Delivery edited, replay rebuilt, and audit logged.");
      await refreshCorrections();
    } finally {
      setSavingEdit(false);
    }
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
            {effectiveOnline
              ? liveTransport === "ably"
                ? "Ably Live"
                : "Online Synced"
              : `Offline (${pendingQueue.length} queued)`}
          </span>

          <button
            type="button"
            onClick={() => {
              setSyncPaused(false);
              setSimulateOffline((v) => !v);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            {simulateOffline ? "Resume Network" : "Simulate Offline"}
          </button>

          {pendingQueue.length > 0 ? (
            <button
              type="button"
              disabled={!effectiveOnline || syncing}
              onClick={() => void syncQueueNow(true)}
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
                <div className="space-y-2 rounded-xl border border-red-200 bg-[#FEF2F2] p-3.5">
                  {activeInnings.isFreeHitNext ? (
                    <div className="text-[11px] font-semibold text-[#D97706]">
                      Free Hit active: only Run Out, Obstructing Field, or Retired dismissals are legal.
                    </div>
                  ) : null}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select
                      value={
                        activeInnings.isFreeHitNext && !FREE_HIT_LEGAL_WICKETS.has(wicketType)
                          ? "run_out"
                          : wicketType
                      }
                      onChange={(e) => setWicketType(e.target.value as WicketType)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
                    >
                      <option value="bowled" disabled={activeInnings.isFreeHitNext}>
                        Bowled
                      </option>
                      <option value="caught" disabled={activeInnings.isFreeHitNext}>
                        Caught
                      </option>
                      <option value="lbw" disabled={activeInnings.isFreeHitNext}>
                        LBW
                      </option>
                      <option value="run_out">Run Out</option>
                      <option value="stumped" disabled={activeInnings.isFreeHitNext}>
                        Stumped
                      </option>
                      <option value="hit_wicket" disabled={activeInnings.isFreeHitNext}>
                        Hit Wicket
                      </option>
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

              {/* Recent Deliveries + Edit Correction */}
              {activeInnings.recentDeliveries.length > 0 ? (
                <div
                  data-testid="recent-balls-panel"
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F172A]">
                      Recent Balls (Tap to Edit / Correct)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Rebuilds scorecard deterministically
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {activeInnings.recentDeliveries.slice(0, 8).map((d) => {
                      const label = d.isWicket
                        ? "W"
                        : d.extraType !== "none"
                          ? `${d.totalRunsOnBall}${d.extraType.slice(0, 2).toUpperCase()}`
                          : String(d.totalRunsOnBall);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setEditingDeliveryId(d.id);
                            setEditRunsBatter(d.runsBatter);
                            setEditExtraType(d.extraType as ExtraType);
                            setEditRunsExtras(d.runsExtras);
                            setEditIsWicket(d.isWicket);
                            const ballLabel = `${Math.max(0, d.overNumber - 1)}.${d.ballInOver}`;
                            setEditReason(`Correction for ${ballLabel}`);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                            editingDeliveryId === d.id
                              ? "border-[#2563EB] bg-[#DBEAFE] text-[#2563EB]"
                              : d.isWicket
                                ? "border-red-200 bg-[#FEE2E2] text-[#DC2626]"
                                : "border-slate-200 bg-white text-[#0F172A] hover:border-[#2563EB]"
                          }`}
                        >
                          <span className="text-[10px] font-medium text-slate-500">
                            {Math.max(0, d.overNumber - 1)}.{d.ballInOver}
                          </span>
                          <span>{label}</span>
                          <Pencil className="h-3 w-3 text-slate-400" />
                        </button>
                      );
                    })}
                  </div>

                  {editingDeliveryId ? (
                    <form
                      onSubmit={handleSaveDeliveryEdit}
                      className="mt-3 grid gap-2 rounded-lg border border-blue-200 bg-white p-3 sm:grid-cols-6 sm:items-end"
                    >
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Bat Runs
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={12}
                          value={editRunsBatter}
                          onChange={(e) => setEditRunsBatter(Number(e.target.value))}
                          className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Extra Type
                        </label>
                        <select
                          value={editExtraType}
                          onChange={(e) => setEditExtraType(e.target.value as ExtraType)}
                          className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        >
                          <option value="none">None</option>
                          <option value="wide">Wide</option>
                          <option value="noball">No Ball</option>
                          <option value="bye">Bye</option>
                          <option value="legbye">Leg Bye</option>
                          <option value="penalty">Penalty</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Extras
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={12}
                          disabled={editExtraType === "none"}
                          value={editExtraType === "none" ? 0 : editRunsExtras}
                          onChange={(e) => setEditRunsExtras(Number(e.target.value))}
                          className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-40"
                        />
                      </div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-[#DC2626]">
                        <input
                          type="checkbox"
                          checked={editIsWicket}
                          onChange={(e) => setEditIsWicket(e.target.checked)}
                        />
                        Wicket
                      </label>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Reason
                        </label>
                        <input
                          required
                          minLength={3}
                          value={editReason}
                          onChange={(e) => setEditReason(e.target.value)}
                          className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="flex-1 rounded bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          {savingEdit ? "Saving..." : "Apply"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDeliveryId(null)}
                          className="rounded border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Live Innings Mini-Scorecard */}
          {activeInnings &&
          (activeInnings.battingScorecards.length > 0 ||
            activeInnings.bowlingScorecards.length > 0) ? (
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Live Batting Card
                </h3>
                <div className="mt-2 divide-y divide-slate-100 text-xs">
                  {activeInnings.battingScorecards.map((b) => (
                    <div key={b.playerId} className="flex items-center justify-between py-1.5">
                      <div>
                        <span className="font-semibold text-[#0F172A]">
                          {allPlayersMap.get(b.playerId) ?? "Batter"}
                          {b.playerId === activeInnings.strikerId ? " *" : ""}
                        </span>
                        <div className="text-[11px] text-slate-500">{b.dismissalText}</div>
                      </div>
                      <span className="font-mono font-bold text-[#0F172A]">
                        {b.runs} ({b.ballsFaced})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Live Bowling Figures
                </h3>
                <div className="mt-2 divide-y divide-slate-100 text-xs">
                  {activeInnings.bowlingScorecards.map((bw) => (
                    <div key={bw.playerId} className="flex items-center justify-between py-1.5">
                      <span className="font-semibold text-[#0F172A]">
                        {allPlayersMap.get(bw.playerId) ?? "Bowler"}
                      </span>
                      <span className="font-mono text-[#0F172A]">
                        {formatOvers(bw.legalBalls, displaySnapshot.rules.ballsPerOver)}-{bw.maidens}-
                        {bw.runsConceded}-
                        <strong className="text-[#DC2626]">{bw.wickets}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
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
