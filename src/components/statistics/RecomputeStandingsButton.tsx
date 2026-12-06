"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export function RecomputeStandingsButton({ tournamentId }: { tournamentId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleRecompute() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/standings`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to recompute standings");
        return;
      }
      setMessage("NRR & Points updated");
      router.refresh();
    } catch {
      setError("Network error updating standings");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={handleRecompute}
        className="inline-flex items-center gap-1.5 rounded-lg border border-green-300 bg-[#DCFCE7] px-3 py-1.5 text-xs font-semibold text-[#16A34A] hover:bg-green-200 disabled:opacity-50"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
        {busy ? "Recomputing..." : "Recompute NRR & Standings"}
      </button>
      {message ? <span className="text-xs font-semibold text-[#16A34A]">{message}</span> : null}
      {error ? <span className="text-xs font-semibold text-[#DC2626]">{error}</span> : null}
    </div>
  );
}
