"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarPlus, ExternalLink, Radio, Save, Settings } from "lucide-react";

export interface MatchDirectoryItem {
  id: string;
  tournamentId: string;
  tournamentName: string;
  matchNumber: number;
  stageLabel: string;
  venue: string;
  status: string;
  homeCode: string;
  awayCode: string;
  youtubeLiveUrl: string | null;
  youtubeBroadcastStatus: string;
  scheduledStart: string;
}

export function MatchesDirectoryClient({
  initialMatches,
  tournaments,
  teams,
}: {
  initialMatches: MatchDirectoryItem[];
  tournaments: Array<{ id: string; name: string }>;
  teams: Array<{ id: string; name: string; shortCode: string }>;
}) {
  const [matchList, setMatchList] = useState(initialMatches);
  const [selectedTid, setSelectedTid] = useState(tournaments[0]?.id ?? "");
  const [homeTeamId, setHomeTeamId] = useState(teams[0]?.id ?? "");
  const [awayTeamId, setAwayTeamId] = useState(teams[1]?.id ?? teams[0]?.id ?? "");
  const [venue, setVenue] = useState("Main Cricket Ground");
  const [matchNumber, setMatchNumber] = useState(initialMatches.length + 1);

  const [ytEdits, setYtEdits] = useState<
    Record<string, { url: string; status: "scheduled" | "live" | "ended" }>
  >(() =>
    Object.fromEntries(
      initialMatches.map((m) => [
        m.id,
        {
          url: m.youtubeLiveUrl ?? "",
          status: (m.youtubeBroadcastStatus as "scheduled" | "live" | "ended") || "scheduled",
        },
      ]),
    ),
  );

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);

  async function handleSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTid || scheduling) return;
    setScheduling(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/tournaments/${selectedTid}/matches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          homeTeamId,
          awayTeamId,
          matchNumber: Number(matchNumber),
          venue,
          scheduledStart: new Date().toISOString(),
        }),
      });
      const data = (await res.json()) as {
        match?: { id: string; matchNumber: number; status: string; venue: string; stageLabel: string };
        error?: string;
      };
      if (!res.ok || !data.match) {
        setError(data.error ?? "Failed to schedule fixture");
        return;
      }

      const homeCode = teams.find((t) => t.id === homeTeamId)?.shortCode ?? "HOME";
      const awayCode = teams.find((t) => t.id === awayTeamId)?.shortCode ?? "AWAY";
      const tournamentName = tournaments.find((t) => t.id === selectedTid)?.name ?? "Tournament";
      const newRow: MatchDirectoryItem = {
        id: data.match.id,
        tournamentId: selectedTid,
        tournamentName,
        matchNumber: data.match.matchNumber,
        stageLabel: data.match.stageLabel,
        venue: data.match.venue,
        status: data.match.status,
        homeCode,
        awayCode,
        youtubeLiveUrl: null,
        youtubeBroadcastStatus: "scheduled",
        scheduledStart: new Date().toISOString(),
      };
      setMatchList((prev) => [newRow, ...prev]);
      setYtEdits((prev) => ({
        ...prev,
        [newRow.id]: { url: "", status: "scheduled" },
      }));
      setMatchNumber((n) => n + 1);
      setNotice(`Scheduled Match #${data.match.matchNumber}`);
    } finally {
      setScheduling(false);
    }
  }

  async function saveBroadcast(matchId: string) {
    const draft = ytEdits[matchId];
    if (!draft) return;
    setSavingId(matchId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/matches/${matchId}/broadcast`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          youtubeLiveUrl: draft.url.trim() || null,
          youtubeBroadcastStatus: draft.status,
        }),
      });
      const data = (await res.json()) as {
        match?: { youtubeLiveUrl: string | null; youtubeBroadcastStatus: string };
        error?: string;
      };
      if (!res.ok || !data.match) {
        setError(data.error ?? "Failed updating broadcast settings");
        return;
      }
      setMatchList((prev) =>
        prev.map((m) =>
          m.id === matchId
            ? {
                ...m,
                youtubeLiveUrl: data.match!.youtubeLiveUrl,
                youtubeBroadcastStatus: data.match!.youtubeBroadcastStatus,
              }
            : m,
        ),
      );
      setNotice("Saved official YouTube Live URL and broadcast status.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div className="rounded-xl border border-red-200 bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#DC2626]">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-xl border border-green-200 bg-[#DCFCE7] px-4 py-3 text-xs font-medium text-[#16A34A]">
          {notice}
        </div>
      ) : null}

      {/* Quick Schedule Match */}
      <form
        onSubmit={handleSchedule}
        className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5"
      >
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
          <CalendarPlus className="h-4 w-4 text-[#2563EB]" />
          Schedule New Fixture
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={selectedTid}
            onChange={(e) => setSelectedTid(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            value={homeTeamId}
            onChange={(e) => setHomeTeamId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                Home: {t.shortCode}
              </option>
            ))}
          </select>
          <select
            value={awayTeamId}
            onChange={(e) => setAwayTeamId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                Away: {t.shortCode}
              </option>
            ))}
          </select>
          <input
            required
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="Venue"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              value={matchNumber}
              onChange={(e) => setMatchNumber(Number(e.target.value))}
              className="w-20 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
            />
            <button
              type="submit"
              disabled={scheduling}
              className="flex-1 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {scheduling ? "Scheduling..." : "Schedule"}
            </button>
          </div>
        </div>
      </form>

      {/* Matches + YouTube Broadcast Settings */}
      <div className="space-y-4">
        {matchList.map((match) => {
          const yt = ytEdits[match.id] ?? {
            url: match.youtubeLiveUrl ?? "",
            status: (match.youtubeBroadcastStatus as "scheduled" | "live" | "ended") || "scheduled",
          };

          return (
            <div
              key={match.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-[#0F172A]">
                      Match #{match.matchNumber}
                    </span>
                    <span className="text-sm font-bold text-[#0F172A]">
                      {match.homeCode} vs {match.awayCode}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        match.status === "live"
                          ? "bg-[#FEE2E2] text-[#DC2626]"
                          : match.status === "completed"
                            ? "bg-[#DCFCE7] text-[#16A34A]"
                            : "bg-[#FEF3C7] text-[#D97706]"
                      }`}
                    >
                      {match.status}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {match.tournamentName} • {match.venue} • {match.stageLabel}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/matches/${match.id}/setup`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-100"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Playing XI &amp; Officials
                  </Link>
                  <Link
                    href={`/matches/${match.id}`}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                  >
                    Scorecard Review
                  </Link>
                  <Link
                    href={`/scorer/${match.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    Live Control
                  </Link>
                </div>
              </div>

              {/* YouTube Live Broadcast Settings Row */}
              <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-2">
                  <div className="text-xs font-bold text-[#0F172A]">YouTube Broadcast</div>
                  <span
                    className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                      yt.status === "live"
                        ? "bg-[#FEE2E2] text-[#DC2626]"
                        : yt.status === "scheduled"
                          ? "bg-[#FEF3C7] text-[#D97706]"
                          : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {yt.status}
                  </span>
                </div>

                <div className="lg:col-span-5">
                  <input
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=..."
                    value={yt.url}
                    onChange={(e) =>
                      setYtEdits((prev) => ({
                        ...prev,
                        [match.id]: { ...yt, url: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#0F172A]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <select
                    aria-label="Broadcast status"
                    value={yt.status}
                    onChange={(e) =>
                      setYtEdits((prev) => ({
                        ...prev,
                        [match.id]: {
                          ...yt,
                          status: e.target.value as "scheduled" | "live" | "ended",
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="live">Live</option>
                    <option value="ended">Ended</option>
                  </select>
                </div>

                <div className="flex gap-2 lg:col-span-3 lg:justify-end">
                  <button
                    type="button"
                    disabled={savingId === match.id}
                    onClick={() => saveBroadcast(match.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingId === match.id ? "Saving..." : "Save URL"}
                  </button>
                  {yt.url ? (
                    <a
                      href={yt.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}

        {matchList.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-8 text-center text-xs text-slate-600">
            No matches scheduled yet. Use the form above to schedule your first fixture.
          </div>
        ) : null}
      </div>
    </div>
  );
}
