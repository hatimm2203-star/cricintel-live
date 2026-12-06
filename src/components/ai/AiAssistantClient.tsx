"use client";

import { useState } from "react";
import { Lock, Sparkles } from "lucide-react";

interface AiMatchOption {
  id: string;
  label: string;
  status: string;
}

interface InsightPayload {
  headline: string;
  source: string;
  matchSummary: string;
  keyPerformers: Array<{
    playerId: string;
    name: string;
    role: string;
    statLine: string;
  }>;
  momentumNotes: string[];
  winContext: string;
}

interface SavedInsightRecord {
  id: string;
  matchId: string;
  generatedAt: string;
  contentJson: InsightPayload;
}

const PRESET_PROMPTS = [
  "Summarize current innings momentum & death-over win factors",
  "Highlight top batters, economical bowlers & top Wagon Wheel shot zones",
  "Identify bowling discipline patterns (no-ball reasons & extras)",
  "Draft an official post-match summary from verified scorecard events",
];

export function AiAssistantClient({
  matches,
  initialMatchId,
  initialInsight,
}: {
  matches: AiMatchOption[];
  initialMatchId: string;
  initialInsight: SavedInsightRecord | null;
}) {
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatchId);
  const [prompt, setPrompt] = useState(PRESET_PROMPTS[0]!);
  const [insight, setInsight] = useState<SavedInsightRecord | null>(initialInsight);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadCached(matchId: string) {
    setSelectedMatchId(matchId);
    setError(null);
    const res = await fetch(`/api/matches/${matchId}/insights`);
    if (res.ok) {
      const data = (await res.json()) as { insight: SavedInsightRecord | null };
      setInsight(data.insight);
    }
  }

  async function generate() {
    if (!selectedMatchId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/matches/${selectedMatchId}/insights`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = (await res.json()) as {
        insight?: SavedInsightRecord;
        error?: string;
      };
      if (!res.ok || !data.insight) {
        setError(data.error ?? "Failed generating AI insight");
        return;
      }
      setInsight(data.insight);
    } catch {
      setError("Network error requesting AI insight");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-200 bg-[#F0FDF4] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[#16A34A]">
          <Lock className="h-4 w-4" />
          Read-Only Isolation: AI reads only committed Neon scorecards &amp; deliveries (never mutates scores or standings).
        </div>
        <span className="rounded bg-white px-2.5 py-0.5 font-semibold text-[#0F172A] ring-1 ring-green-200">
          {insight?.contentJson?.source === "openai" ? "OpenAI + Verified Scorecard" : "Deterministic Verified Engine"}
        </span>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#DC2626]">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Scope & Presets */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A]">
              Target Match Scope
            </label>
            <select
              value={selectedMatchId}
              onChange={(e) => loadCached(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#0F172A]">Quick Operator Prompts</div>
            <div className="mt-2 space-y-2">
              {PRESET_PROMPTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPrompt(preset)}
                  className={`w-full rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                    prompt === preset
                      ? "border-[#2563EB] bg-[#EFF6FF] font-semibold text-[#2563EB]"
                      : "border-slate-200 bg-white text-[#0F172A] hover:border-slate-300"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Analysis Card & Input */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          {insight?.contentJson ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#2563EB]">
                    {insight.contentJson.headline}
                  </span>
                  <span className="rounded bg-[#FEF3C7] px-2 py-0.5 font-semibold text-[#D97706]">
                    {new Date(insight.generatedAt).toLocaleString()}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#0F172A]">
                  {insight.contentJson.matchSummary}
                </p>
                <div className="mt-2 rounded-lg border border-green-200 bg-[#F0FDF4] px-3 py-2 text-xs font-semibold text-[#16A34A]">
                  {insight.contentJson.winContext}
                </div>
              </div>

              {insight.contentJson.momentumNotes?.length > 0 ? (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Momentum, Shot Zones &amp; Discipline Notes
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#0F172A]">
                    {insight.contentJson.momentumNotes.map((note, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2"
                      >
                        {note}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {insight.contentJson.keyPerformers?.length > 0 ? (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Key Performers
                  </h3>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {insight.contentJson.keyPerformers.map((perf) => (
                      <div
                        key={`${perf.playerId}-${perf.role}`}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <div className="font-bold text-[#0F172A]">{perf.name}</div>
                        <div className="text-slate-600">
                          {perf.role.toUpperCase()} • {perf.statLine}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-8 text-center text-xs text-slate-500">
              No cached insight for this match yet. Select a prompt below and click Generate Insight.
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask a tactical or match summary question..."
              className="min-w-52 flex-1 rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="button"
              disabled={busy || !selectedMatchId}
              onClick={generate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busy ? "Generating..." : "Generate Insight"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
