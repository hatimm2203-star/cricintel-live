"use client";

import { useState } from "react";
import { Lock, Unlock, UserCheck, CheckSquare } from "lucide-react";

interface SquadOption {
  playerId: string;
  displayName: string;
  playingRole: string;
}

interface OfficialRow {
  id: string;
  userId: string;
  userName: string;
  officialRole: string;
}

export function MatchSetupClient({
  matchId,
  homeTeam,
  awayTeam,
  homeSquad,
  awaySquad,
  initialOfficials,
  initialXiPlayerIds,
  initialLocked,
  canAssignOfficials,
  canLockXi,
  canSubmitHomeXi,
  canSubmitAwayXi,
  isSuperAdmin = false,
}: {
  matchId: string;
  homeTeam: { id: string; name: string; shortCode: string };
  awayTeam: { id: string; name: string; shortCode: string };
  homeSquad: SquadOption[];
  awaySquad: SquadOption[];
  initialOfficials: OfficialRow[];
  initialXiPlayerIds: { home: string[]; away: string[] };
  initialLocked: boolean;
  canAssignOfficials: boolean;
  canLockXi: boolean;
  canSubmitHomeXi: boolean;
  canSubmitAwayXi: boolean;
  isSuperAdmin?: boolean;
}) {
  const [locked, setLocked] = useState(initialLocked);
  const [homeSelected, setHomeSelected] = useState<string[]>(initialXiPlayerIds.home);
  const [awaySelected, setAwaySelected] = useState<string[]>(initialXiPlayerIds.away);
  const [officials, setOfficials] = useState(initialOfficials);
  const [officialUserId, setOfficialUserId] = useState("");
  const [officialRole, setOfficialRole] = useState<
    "primary_scorer" | "backup_scorer" | "umpire_1" | "umpire_2" | "match_referee"
  >("primary_scorer");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function togglePlayer(teamSide: "home" | "away", playerId: string) {
    const setter = teamSide === "home" ? setHomeSelected : setAwaySelected;
    setter((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId],
    );
  }

  async function submitXi(teamId: string, selectedIds: string[]) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/matches/${matchId}/playing-xi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teamId,
        players: selectedIds.map((playerId, index) => ({
          playerId,
          battingOrderHint: index + 1,
          isCaptain: index === 0,
        })),
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Unable to save Playing XI");
      return;
    }
    setNotice("Playing XI saved and verified against tournament squad.");
  }

  async function toggleLock() {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/matches/${matchId}/playing-xi`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locked: !locked }),
    });
    const data = (await res.json()) as { match?: { playingXiLocked: boolean }; error?: string };
    if (!res.ok || !data.match) {
      setError(data.error ?? "Unable to update Playing XI lock");
      return;
    }
    setLocked(data.match.playingXiLocked);
    setNotice(data.match.playingXiLocked ? "Playing XI locked by official." : "Playing XI unlocked.");
  }

  async function assignOfficial(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/matches/${matchId}/officials`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: officialUserId.trim(), officialRole }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to assign official");
      return;
    }
    setOfficialUserId("");
    const refresh = await fetch(`/api/matches/${matchId}/officials`);
    if (refresh.ok) {
      const list = (await refresh.json()) as { officials: OfficialRow[] };
      setOfficials(list.officials);
    }
    setNotice("Match official assigned and RBAC scope synchronized.");
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div className="rounded-xl border border-red-200 bg-[#FEE2E2] p-4 text-xs font-medium text-[#DC2626]">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-xl border border-green-200 bg-[#DCFCE7] p-4 text-xs font-medium text-[#16A34A]">
          {notice}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
        <div className="text-xs text-[#0F172A]">
          Playing XI Status:{" "}
          <strong className={locked ? "text-[#D97706]" : "text-[#16A34A]"}>
            {locked ? "Locked (Post-Toss)" : "Open for Submission"}
          </strong>
        </div>
        {canLockXi ? (
          <button
            type="button"
            onClick={toggleLock}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
          >
            {locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            {locked ? "Unlock Playing XI" : "Verify & Lock XI"}
          </button>
        ) : null}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {[
          {
            side: "home" as const,
            team: homeTeam,
            squad: homeSquad,
            selected: homeSelected,
            canSubmit: canSubmitHomeXi,
          },
          {
            side: "away" as const,
            team: awayTeam,
            squad: awaySquad,
            selected: awaySelected,
            canSubmit: canSubmitAwayXi,
          },
        ].map((panel) => (
          <div
            key={panel.team.id}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <h2 className="flex items-center justify-between text-sm font-bold text-[#0F172A]">
              <span>
                {panel.team.name} ({panel.team.shortCode})
              </span>
              <span className="text-xs font-semibold text-slate-500">
                {panel.selected.length} selected
              </span>
            </h2>

            <div className="mt-4 space-y-2">
              {panel.squad.map((p) => {
                const isChecked = panel.selected.includes(p.playerId);
                return (
                  <label
                    key={p.playerId}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A]"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        disabled={!panel.canSubmit || (locked && !isSuperAdmin)}
                        checked={isChecked}
                        onChange={() => togglePlayer(panel.side, p.playerId)}
                        className="accent-[#2563EB]"
                      />
                      {p.displayName}
                    </span>
                    <span className="text-[11px] text-slate-500">{p.playingRole}</span>
                  </label>
                );
              })}
              {panel.squad.length === 0 ? (
                <p className="text-xs text-slate-500">No squad players registered.</p>
              ) : null}
            </div>

            {panel.canSubmit ? (
              <button
                type="button"
                disabled={(locked && !isSuperAdmin) || panel.selected.length === 0}
                onClick={() => submitXi(panel.team.id, panel.selected)}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                Save {panel.team.shortCode} XI
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
          <UserCheck className="h-4 w-4 text-[#2563EB]" />
          Assigned Match Officials
        </h2>

        <ul className="mt-3 divide-y divide-slate-200 text-xs">
          {officials.map((o) => (
            <li key={o.id} className="flex items-center justify-between py-2 text-[#0F172A]">
              <span className="font-medium">{o.userName}</span>
              <span className="rounded bg-[#DBEAFE] px-2 py-0.5 text-[11px] font-semibold text-[#2563EB]">
                {o.officialRole}
              </span>
            </li>
          ))}
          {officials.length === 0 ? (
            <li className="py-2 text-slate-500">No officials assigned yet.</li>
          ) : null}
        </ul>

        {canAssignOfficials ? (
          <form onSubmit={assignOfficial} className="mt-4 flex flex-wrap gap-3">
            <input
              required
              placeholder="Official User ID"
              value={officialUserId}
              onChange={(e) => setOfficialUserId(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
            />
            <select
              value={officialRole}
              onChange={(e) =>
                setOfficialRole(
                  e.target.value as
                    | "primary_scorer"
                    | "backup_scorer"
                    | "umpire_1"
                    | "umpire_2"
                    | "match_referee",
                )
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
            >
              <option value="primary_scorer">Primary Scorer</option>
              <option value="backup_scorer">Backup Scorer</option>
              <option value="umpire_1">Umpire 1</option>
              <option value="umpire_2">Umpire 2</option>
              <option value="match_referee">Match Referee</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Assign Official
            </button>
          </form>
        ) : null}
      </section>
    </div>
  );
}
