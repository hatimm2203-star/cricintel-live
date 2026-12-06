"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DownloadCloud,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCircle,
  Users,
  X,
} from "lucide-react";

interface TournamentOption {
  id: string;
  name: string;
  format: string;
  status: string;
}

interface TeamRow {
  id: string;
  name: string;
  shortCode: string;
  primaryColor: string;
  logoUrl?: string | null;
}

type CareerStats = Record<string, string | number | null>;

function statStr(stats: CareerStats | null | undefined, key: string): string {
  const val = stats?.[key];
  return val === null || val === undefined ? "" : String(val).trim();
}

interface PlayerRow {
  id: string;
  fullName: string;
  displayName: string;
  playingRole: string;
  photoUrl?: string | null;
  teamId?: string | null;
  careerStatsJson?: CareerStats | null;
  auctionSoldPrice?: number | null;
}

const ROLE_LABELS: Record<string, string> = {
  batter: "Batsman",
  bowler: "Bowler",
  all_rounder: "All-rounder",
  wicketkeeper_batter: "Wicketkeeper",
};

export function TeamsPlayersClient({
  tournaments,
  initialTeams,
  initialPlayers,
  initialTeamFilter = "all",
}: {
  tournaments: TournamentOption[];
  initialTeams: TeamRow[];
  initialPlayers: PlayerRow[];
  initialTeamFilter?: string;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"players" | "teams">("players");
  const [teams, setTeams] = useState<TeamRow[]>(initialTeams);
  const [players, setPlayers] = useState<PlayerRow[]>(initialPlayers);
  const [selectedTid, setSelectedTid] = useState(tournaments[0]?.id ?? "");

  const [teamFilter, setTeamFilter] = useState<string>(initialTeamFilter);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add/Edit Player Drawer state
  const [playerDrawerOpen, setPlayerDrawerOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<PlayerRow | null>(null);
  const [pName, setPName] = useState("");
  const [pRole, setPRole] = useState<
    "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter"
  >("batter");
  const [pTeamId, setPTeamId] = useState<string>(initialTeams[0]?.id ?? "");
  const [pPhotoUrl, setPPhotoUrl] = useState("");
  const [pPhotoFile, setPPhotoFile] = useState<File | null>(null);
  const [pMatches, setPMatches] = useState("");
  const [pRuns, setPRuns] = useState("");
  const [pStrikeRate, setPStrikeRate] = useState("");
  const [pHighestScore, setPHighestScore] = useState("");
  const [pWickets, setPWickets] = useState("");
  const [pEconomy, setPEconomy] = useState("");
  const [pBestBowling, setPBestBowling] = useState("");

  // Add/Edit Team Drawer state
  const [teamDrawerOpen, setTeamDrawerOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamRow | null>(null);
  const [tName, setTName] = useState("");
  const [tCode, setTCode] = useState("");
  const [tColor, setTColor] = useState("#2563EB");
  const [tLogoUrl, setTLogoUrl] = useState("");
  const [tLogoFile, setTLogoFile] = useState<File | null>(null);

  // Auction / CSV Import Modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<"tcl_auction" | "csv" | "json_sheets">(
    "tcl_auction",
  );
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [csvText, setCsvText] = useState("");
  const [csvTeamId, setCsvTeamId] = useState(initialTeams[0]?.id ?? "");
  const [jsonText, setJsonText] = useState("");

  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const teamCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of players) {
      if (p.teamId) {
        counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1);
      }
    }
    return counts;
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (teamFilter !== "all") {
        if (teamFilter === "unassigned" && p.teamId) return false;
        if (teamFilter !== "unassigned" && p.teamId !== teamFilter) return false;
      }
      if (!q) return true;
      const tNameLower = p.teamId ? (teamMap.get(p.teamId)?.name.toLowerCase() ?? "") : "";
      return (
        p.fullName.toLowerCase().includes(q) ||
        (ROLE_LABELS[p.playingRole] ?? p.playingRole).toLowerCase().includes(q) ||
        tNameLower.includes(q)
      );
    });
  }, [players, search, teamFilter, teamMap]);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) => t.name.toLowerCase().includes(q) || t.shortCode.toLowerCase().includes(q),
    );
  }, [search, teams]);

  function resetPlayerStatsForm(stats?: CareerStats | null) {
    setPMatches(statStr(stats, "matches"));
    setPRuns(statStr(stats, "runs"));
    setPStrikeRate(statStr(stats, "strike_rate"));
    setPHighestScore(statStr(stats, "highest_score"));
    setPWickets(statStr(stats, "wickets"));
    setPEconomy(statStr(stats, "economy"));
    setPBestBowling(statStr(stats, "best_bowling"));
  }

  function openAddPlayer() {
    setEditingPlayer(null);
    setPName("");
    setPRole("batter");
    setPTeamId(teamFilter !== "all" && teamFilter !== "unassigned" ? teamFilter : (teams[0]?.id ?? ""));
    setPPhotoUrl("");
    setPPhotoFile(null);
    resetPlayerStatsForm(null);
    setPlayerDrawerOpen(true);
  }

  function openEditPlayer(p: PlayerRow) {
    setEditingPlayer(p);
    setPName(p.fullName);
    setPRole(
      (p.playingRole as "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter") ||
        "batter",
    );
    setPTeamId(p.teamId ?? "");
    setPPhotoUrl(p.photoUrl ?? "");
    setPPhotoFile(null);
    resetPlayerStatsForm(p.careerStatsJson);
    setPlayerDrawerOpen(true);
  }

  function openAddTeam() {
    setEditingTeam(null);
    setTName("");
    setTCode("");
    setTColor("#2563EB");
    setTLogoUrl("");
    setTLogoFile(null);
    setTeamDrawerOpen(true);
  }

  function openEditTeam(t: TeamRow) {
    setEditingTeam(t);
    setTName(t.name);
    setTCode(t.shortCode);
    setTColor(t.primaryColor || "#2563EB");
    setTLogoUrl(t.logoUrl ?? "");
    setTLogoFile(null);
    setTeamDrawerOpen(true);
  }

  async function uploadAssetFile(
    file: File,
    entityType: "team_logo" | "player_photo",
    entityId: string,
  ): Promise<string | null> {
    const form = new FormData();
    form.set("file", file);
    form.set("entityType", entityType);
    form.set("entityId", entityId);
    if (entityType === "team_logo") {
      form.set("scopeType", "team");
      form.set("scopeId", entityId);
    } else if (selectedTid) {
      form.set("scopeType", "tournament");
      form.set("scopeId", selectedTid);
    }
    const res = await fetch("/api/media/upload", { method: "POST", body: form });
    const data = (await res.json()) as { asset?: { blobUrl: string }; error?: string };
    if (!res.ok || !data.asset) {
      throw new Error(data.error ?? "Image upload failed");
    }
    return data.asset.blobUrl;
  }

  async function handleSavePlayer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cleanUrl = pPhotoUrl.trim() || null;
      const statsDraft: CareerStats = {};
      const statEntries: Array<[string, string]> = [
        ["matches", pMatches],
        ["runs", pRuns],
        ["strike_rate", pStrikeRate],
        ["highest_score", pHighestScore],
        ["wickets", pWickets],
        ["economy", pEconomy],
        ["best_bowling", pBestBowling],
      ];
      for (const [k, raw] of statEntries) {
        const trimmed = raw.trim();
        if (trimmed) statsDraft[k] = trimmed;
      }
      const nextCareerStats: CareerStats | null =
        Object.keys(statsDraft).length > 0
          ? { ...(editingPlayer?.careerStatsJson ?? {}), ...statsDraft }
          : null;
      if (editingPlayer) {
        const res = await fetch("/api/players", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingPlayer.id,
            fullName: pName.trim(),
            displayName: pName.trim().slice(0, 40),
            playingRole: pRole,
            tournamentId: selectedTid || undefined,
            teamId: pTeamId || null,
            photoUrl: pPhotoFile ? undefined : cleanUrl,
            careerStatsJson: nextCareerStats,
          }),
        });
        const data = (await res.json()) as { player?: PlayerRow; error?: string };
        if (!res.ok || !data.player) {
          setError(data.error ?? "Failed updating player");
          return;
        }
        let finalPhoto = cleanUrl;
        if (pPhotoFile) {
          finalPhoto = await uploadAssetFile(pPhotoFile, "player_photo", editingPlayer.id);
        }
        setPlayers((prev) =>
          prev.map((row) =>
            row.id === editingPlayer.id
              ? {
                  ...row,
                  fullName: data.player!.fullName,
                  displayName: data.player!.displayName,
                  playingRole: data.player!.playingRole,
                  teamId: pTeamId || null,
                  photoUrl: finalPhoto,
                  careerStatsJson: data.player!.careerStatsJson ?? nextCareerStats,
                }
              : row,
          ),
        );
        setNotice(`Updated ${pName.trim()}`);
      } else {
        const res = await fetch("/api/players", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: pName.trim(),
            displayName: pName.trim().slice(0, 40),
            playingRole: pRole,
            tournamentId: selectedTid || undefined,
            teamId: pTeamId || undefined,
            photoUrl: pPhotoFile ? null : cleanUrl,
            careerStatsJson: nextCareerStats,
          }),
        });
        const data = (await res.json()) as { player?: PlayerRow; error?: string };
        if (!res.ok || !data.player) {
          setError(data.error ?? "Failed adding player");
          return;
        }
        let finalPhoto = cleanUrl;
        if (pPhotoFile) {
          finalPhoto = await uploadAssetFile(pPhotoFile, "player_photo", data.player.id);
        }
        setPlayers((prev) => [
          {
            ...data.player!,
            teamId: pTeamId || null,
            photoUrl: finalPhoto,
            careerStatsJson: data.player!.careerStatsJson ?? nextCareerStats,
          },
          ...prev,
        ]);
        setNotice(`Added ${data.player.fullName}`);
      }
      setPlayerDrawerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed saving player");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePlayer(p: PlayerRow) {
    if (!window.confirm(`Remove ${p.fullName}?`)) return;
    setError(null);
    setNotice(null);
    const snapshot = players;
    setPlayers((prev) => prev.filter((row) => row.id !== p.id));
    setNotice(`Removed ${p.fullName}`);
    try {
      const res = await fetch(`/api/players?id=${encodeURIComponent(p.id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setPlayers(snapshot);
        setNotice(null);
        setError(data.error ?? "Could not delete player");
      }
    } catch {
      setPlayers(snapshot);
      setNotice(null);
      setError("Network error deleting player");
    }
  }

  async function handleSaveTeam(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cleanLogo = tLogoUrl.trim() || null;
      if (editingTeam) {
        const res = await fetch("/api/teams", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingTeam.id,
            name: tName.trim(),
            shortCode: tCode.trim().toUpperCase(),
            primaryColor: tColor,
            logoUrl: tLogoFile ? undefined : cleanLogo,
          }),
        });
        const data = (await res.json()) as { team?: TeamRow; error?: string };
        if (!res.ok || !data.team) {
          setError(data.error ?? "Failed updating team");
          return;
        }
        let finalLogo = cleanLogo;
        if (tLogoFile) {
          finalLogo = await uploadAssetFile(tLogoFile, "team_logo", editingTeam.id);
        }
        setTeams((prev) =>
          prev.map((row) =>
            row.id === editingTeam.id
              ? {
                  ...row,
                  name: data.team!.name,
                  shortCode: data.team!.shortCode,
                  primaryColor: data.team!.primaryColor,
                  logoUrl: finalLogo,
                }
              : row,
          ),
        );
        setNotice(`Updated ${data.team.name}`);
      } else {
        const res = await fetch("/api/teams", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: tName.trim(),
            shortCode: tCode.trim().toUpperCase(),
            primaryColor: tColor,
            logoUrl: tLogoFile ? null : cleanLogo,
            tournamentId: selectedTid || undefined,
          }),
        });
        const data = (await res.json()) as { team?: TeamRow; error?: string };
        if (!res.ok || !data.team) {
          setError(data.error ?? "Failed creating team");
          return;
        }
        let finalLogo = cleanLogo;
        if (tLogoFile) {
          finalLogo = await uploadAssetFile(tLogoFile, "team_logo", data.team.id);
        }
        setTeams((prev) => [...prev, { ...data.team!, logoUrl: finalLogo }]);
        setNotice(`Added team ${data.team.name}`);
      }
      setTeamDrawerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed saving team");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTeam(t: TeamRow) {
    if (!window.confirm(`Delete team ${t.name}?`)) return;
    setError(null);
    setNotice(null);
    const prevTeams = teams;
    const prevPlayers = players;
    const prevFilter = teamFilter;
    setTeams((prev) => prev.filter((row) => row.id !== t.id));
    setPlayers((prev) => prev.map((p) => (p.teamId === t.id ? { ...p, teamId: null } : p)));
    if (teamFilter === t.id) setTeamFilter("all");
    setNotice(`Removed team ${t.name}`);
    try {
      const res = await fetch(`/api/teams?id=${encodeURIComponent(t.id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setTeams(prevTeams);
        setPlayers(prevPlayers);
        setTeamFilter(prevFilter);
        setNotice(null);
        setError(data.error ?? "Could not delete team");
      }
    } catch {
      setTeams(prevTeams);
      setPlayers(prevPlayers);
      setTeamFilter(prevFilter);
      setNotice(null);
      setError("Network error deleting team");
    }
  }

  async function handleAuctionImport(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let payload: Record<string, unknown>;
      if (importMode === "tcl_auction") {
        payload = {
          mode: "tcl_auction",
          replaceExisting,
          tournamentId: replaceExisting ? undefined : selectedTid || undefined,
        };
      } else if (importMode === "csv") {
        payload = {
          mode: "csv",
          tournamentId: selectedTid || undefined,
          teamId: csvTeamId || undefined,
          csvText,
        };
      } else {
        const parsedJson = JSON.parse(jsonText);
        payload = {
          mode: "json_sheets",
          replaceExisting,
          tournamentId: replaceExisting ? undefined : selectedTid || undefined,
          snapshot: parsedJson,
        };
      }

      const res = await fetch("/api/auction/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        teamsImported?: number;
        playersImported?: number;
        teams?: TeamRow[];
        players?: PlayerRow[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Import failed");
        return;
      }
      if (Array.isArray(data.teams) && Array.isArray(data.players)) {
        if (replaceExisting) {
          setTeams(data.teams);
          setPlayers(data.players);
          setTeamFilter("all");
        } else {
          setTeams((prev) => {
            const byId = new Map(prev.map((t) => [t.id, t]));
            for (const t of data.teams!) byId.set(t.id, t);
            return Array.from(byId.values());
          });
          setPlayers((prev) => [...data.players!, ...prev]);
        }
      }
      setImportOpen(false);
      setCsvText("");
      setJsonText("");
      setNotice(
        `Imported ${data.teamsImported ?? 0} team(s) and ${data.playersImported ?? 0} player(s) from auction data.`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid import format");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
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

      {/* Auction-style Tabs & Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("players")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "players"
                ? "bg-[#2563EB] text-white"
                : "border border-slate-200 bg-[#F8FAFC] text-[#0F172A] hover:bg-slate-100"
            }`}
          >
            <UserCircle className="h-4 w-4" />
            Players ({players.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("teams")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
              activeTab === "teams"
                ? "bg-[#2563EB] text-white"
                : "border border-slate-200 bg-[#F8FAFC] text-[#0F172A] hover:bg-slate-100"
            }`}
          >
            <Users className="h-4 w-4" />
            Teams ({teams.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tournaments.length > 0 ? (
            <select
              aria-label="Tournament context"
              value={selectedTid}
              onChange={(e) => setSelectedTid(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          ) : null}

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]"
          >
            <DownloadCloud className="h-3.5 w-3.5 text-[#2563EB]" />
            Import Auction Data
          </button>

          {activeTab === "players" ? (
            <button
              type="button"
              onClick={openAddPlayer}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Player
            </button>
          ) : (
            <button
              type="button"
              onClick={openAddTeam}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Team
            </button>
          )}
        </div>
      </div>

      {/* Search + Team Filter Pills */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {activeTab === "players" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTeamFilter("all")}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                teamFilter === "all"
                  ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
              }`}
            >
              All ({players.length})
            </button>
            {teams.map((t) => {
              const cnt = teamCounts.get(t.id) ?? 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTeamFilter(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    teamFilter === t.id
                      ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                      : "border-slate-200 bg-white text-[#0F172A] hover:border-slate-300"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: t.primaryColor }}
                  />
                  {t.name} ({cnt})
                </button>
              );
            })}
          </div>
        ) : (
          <div className="text-xs font-medium text-slate-500">
            Showing {filteredTeams.length} team(s)
          </div>
        )}

        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={activeTab === "players" ? "Search players..." : "Search teams..."}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-[#0F172A]"
          />
        </div>
      </div>

      {/* PLAYERS TAB */}
      {activeTab === "players" ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-slate-500">
                  <th className="py-3 pl-4 pr-2 font-semibold">#</th>
                  <th className="py-3 px-3 font-semibold">Player</th>
                  <th className="py-3 px-3 font-semibold">Role</th>
                  <th className="py-3 px-3 font-semibold">Team</th>
                  <th className="py-3 px-3 font-semibold">Career Stats</th>
                  <th className="py-3 pl-3 pr-4 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPlayers.map((p, idx) => {
                  const tm = p.teamId ? teamMap.get(p.teamId) : null;
                  return (
                    <tr key={p.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pl-4 pr-2 text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          {p.photoUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={p.photoUrl}
                              alt={p.fullName}
                              loading="lazy"
                              decoding="async"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                              }}
                              className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500">
                              {p.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <span className="font-bold text-[#0F172A]">{p.fullName}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 font-semibold text-[#2563EB]">
                          {ROLE_LABELS[p.playingRole] ?? p.playingRole}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        {tm ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: tm.primaryColor }}
                            />
                            {tm.name}
                          </span>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {p.careerStatsJson && Object.keys(p.careerStatsJson).length > 0 ? (
                          <div className="space-y-0.5 text-[11px] leading-tight">
                            <div className="font-semibold text-[#0F172A]">
                              {[
                                statStr(p.careerStatsJson, "matches")
                                  ? `${statStr(p.careerStatsJson, "matches")}M`
                                  : "",
                                statStr(p.careerStatsJson, "runs")
                                  ? `${statStr(p.careerStatsJson, "runs")}R`
                                  : "",
                                statStr(p.careerStatsJson, "strike_rate")
                                  ? `SR ${statStr(p.careerStatsJson, "strike_rate")}`
                                  : "",
                                statStr(p.careerStatsJson, "highest_score")
                                  ? `HS ${statStr(p.careerStatsJson, "highest_score")}`
                                  : "",
                              ]
                                .filter(Boolean)
                                .join(" • ") || "—"}
                            </div>
                            {(statStr(p.careerStatsJson, "wickets") ||
                              statStr(p.careerStatsJson, "economy") ||
                              statStr(p.careerStatsJson, "best_bowling")) ? (
                              <div className="text-slate-500">
                                {[
                                  statStr(p.careerStatsJson, "wickets")
                                    ? `${statStr(p.careerStatsJson, "wickets")}W`
                                    : "",
                                  statStr(p.careerStatsJson, "economy")
                                    ? `Econ ${statStr(p.careerStatsJson, "economy")}`
                                    : "",
                                  statStr(p.careerStatsJson, "best_bowling")
                                    ? `Best ${statStr(p.careerStatsJson, "best_bowling")}`
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditPlayer(p)}
                            title="Edit player"
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePlayer(p)}
                            title="Remove player"
                            className="rounded-md border border-red-200 bg-[#FEF2F2] p-1.5 text-[#DC2626] hover:bg-red-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredPlayers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      No players found. Use &ldquo;Import Auction Data&rdquo; or &ldquo;Add Player&rdquo;.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* TEAMS TAB */
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {filteredTeams.map((t) => {
            const squad = players.filter((p) => p.teamId === t.id);
            return (
              <div
                key={t.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      {t.logoUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={t.logoUrl}
                          alt={t.name}
                          className="h-12 w-12 shrink-0 rounded-full border border-slate-200 object-cover"
                        />
                      ) : (
                        <span
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: t.primaryColor }}
                        >
                          {t.shortCode}
                        </span>
                      )}
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A]">{t.name}</h3>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {t.shortCode} • {squad.length} Players
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditTeam(t)}
                        className="rounded border border-slate-200 p-1 text-slate-500 hover:border-[#2563EB] hover:text-[#2563EB]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTeam(t)}
                        className="rounded border border-red-200 bg-[#FEF2F2] p-1 text-[#DC2626] hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {squad.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => openEditPlayer(sp)}
                        className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#0F172A] hover:border-[#2563EB]"
                      >
                        {sp.displayName}
                      </button>
                    ))}
                    {squad.length === 0 ? (
                      <span className="text-[11px] text-slate-400">No squad players yet</span>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setTeamFilter(t.id);
                    setActiveTab("players");
                  }}
                  className="mt-4 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB]"
                >
                  View Squad →
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* PLAYER SLIDE-OVER DRAWER (AUCTION STYLE) */}
      {playerDrawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => setPlayerDrawerOpen(false)}
        >
          <div
            className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-base font-bold text-[#0F172A]">
                {editingPlayer ? "Edit Player" : "Add Player"}
              </h3>
              <button
                type="button"
                onClick={() => setPlayerDrawerOpen(false)}
                className="text-slate-500 hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlayer} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">Player Name *</label>
                <input
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">Role</label>
                <select
                  value={pRole}
                  onChange={(e) =>
                    setPRole(
                      e.target.value as
                        | "batter"
                        | "bowler"
                        | "all_rounder"
                        | "wicketkeeper_batter",
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
                >
                  <option value="batter">Batsman</option>
                  <option value="bowler">Bowler</option>
                  <option value="all_rounder">All-rounder</option>
                  <option value="wicketkeeper_batter">Wicketkeeper</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">Team</label>
                <select
                  value={pTeamId}
                  onChange={(e) => setPTeamId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
                >
                  <option value="">Unassigned</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.shortCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">Player Photo</label>
                {pPhotoUrl ? (
                  <div className="mt-2 flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pPhotoUrl}
                      alt="Preview"
                      className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPPhotoUrl("");
                        setPPhotoFile(null);
                      }}
                      className="text-xs font-semibold text-[#DC2626] hover:underline"
                    >
                      Clear Photo
                    </button>
                  </div>
                ) : null}
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{pPhotoFile ? pPhotoFile.name : "Upload Photo"}</span>
                  <input
                    type="file"
                    accept="image/webp,image/png,image/jpeg,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setPPhotoFile(f);
                        setPPhotoUrl(URL.createObjectURL(f));
                      }
                    }}
                  />
                </label>
                <input
                  type="url"
                  placeholder="Or paste photo URL..."
                  value={pPhotoFile ? "" : pPhotoUrl}
                  onChange={(e) => {
                    setPPhotoFile(null);
                    setPPhotoUrl(e.target.value);
                  }}
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="mb-2 text-xs font-bold text-[#0F172A]">
                  Career Stats (Auction Baseline)
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Matches</label>
                    <input
                      value={pMatches}
                      onChange={(e) => setPMatches(e.target.value)}
                      placeholder="e.g. 12"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Runs</label>
                    <input
                      value={pRuns}
                      onChange={(e) => setPRuns(e.target.value)}
                      placeholder="e.g. 298"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Strike Rate
                    </label>
                    <input
                      value={pStrikeRate}
                      onChange={(e) => setPStrikeRate(e.target.value)}
                      placeholder="e.g. 185.4"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Highest Score
                    </label>
                    <input
                      value={pHighestScore}
                      onChange={(e) => setPHighestScore(e.target.value)}
                      placeholder="e.g. 74*"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Wickets</label>
                    <input
                      value={pWickets}
                      onChange={(e) => setPWickets(e.target.value)}
                      placeholder="e.g. 14"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Economy</label>
                    <input
                      value={pEconomy}
                      onChange={(e) => setPEconomy(e.target.value)}
                      placeholder="e.g. 6.8"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Best Bowling
                    </label>
                    <input
                      value={pBestBowling}
                      onChange={(e) => setPBestBowling(e.target.value)}
                      placeholder="e.g. 4/12"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2563EB] py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "Saving..." : editingPlayer ? "Save Player" : "Add Player"}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {/* TEAM SLIDE-OVER DRAWER */}
      {teamDrawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => setTeamDrawerOpen(false)}
        >
          <div
            className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-base font-bold text-[#0F172A]">
                {editingTeam ? "Edit Team" : "Add Team"}
              </h3>
              <button
                type="button"
                onClick={() => setTeamDrawerOpen(false)}
                className="text-slate-500 hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTeam} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">Team Name *</label>
                <input
                  required
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Short Code *
                  </label>
                  <input
                    required
                    maxLength={5}
                    value={tCode}
                    onChange={(e) => setTCode(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">Brand Color</label>
                  <input
                    type="color"
                    value={tColor}
                    onChange={(e) => setTColor(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 p-1"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">Team Logo</label>
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#2563EB]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{tLogoFile ? tLogoFile.name : "Upload Logo"}</span>
                  <input
                    type="file"
                    accept="image/webp,image/png,image/jpeg,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setTLogoFile(f);
                        setTLogoUrl(URL.createObjectURL(f));
                      }
                    }}
                  />
                </label>
                <input
                  type="url"
                  placeholder="Or paste logo URL..."
                  value={tLogoFile ? "" : tLogoUrl}
                  onChange={(e) => {
                    setTLogoFile(null);
                    setTLogoUrl(e.target.value);
                  }}
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="mb-2 text-xs font-bold text-[#0F172A]">
                  Career Stats (Auction Baseline)
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Matches</label>
                    <input
                      value={pMatches}
                      onChange={(e) => setPMatches(e.target.value)}
                      placeholder="e.g. 12"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Runs</label>
                    <input
                      value={pRuns}
                      onChange={(e) => setPRuns(e.target.value)}
                      placeholder="e.g. 298"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Strike Rate
                    </label>
                    <input
                      value={pStrikeRate}
                      onChange={(e) => setPStrikeRate(e.target.value)}
                      placeholder="e.g. 185.4"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Highest Score
                    </label>
                    <input
                      value={pHighestScore}
                      onChange={(e) => setPHighestScore(e.target.value)}
                      placeholder="e.g. 74*"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Wickets</label>
                    <input
                      value={pWickets}
                      onChange={(e) => setPWickets(e.target.value)}
                      placeholder="e.g. 14"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Economy</label>
                    <input
                      value={pEconomy}
                      onChange={(e) => setPEconomy(e.target.value)}
                      placeholder="e.g. 6.8"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Best Bowling
                    </label>
                    <input
                      value={pBestBowling}
                      onChange={(e) => setPBestBowling(e.target.value)}
                      placeholder="e.g. 4/12"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2563EB] py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "Saving..." : editingTeam ? "Save Team" : "Create Team"}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {/* IMPORT FROM AUCTION MODAL */}
      {importOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-[#0F172A]">Import from Auction Data</h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="text-slate-500 hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAuctionImport} className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "tcl_auction", label: "TCL 2026 Official" },
                    { id: "csv", label: "Paste CSV" },
                    { id: "json_sheets", label: "Auction JSON" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setImportMode(m.id)}
                    className={`rounded-lg border py-2 text-xs font-bold ${
                      importMode === m.id
                        ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {importMode === "tcl_auction" ? (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-700">
                  Imports all <strong>8 official auction franchises</strong> (Fakhri Club, Fakhri Fighters, Flying Eagles, Game Swingers, Merchant Blasters, Noble Challengers, Raj Royals, Umrali Dynamites) and their <strong>64 sold players + photos</strong> cleanly, removing any extra/unneeded players.
                </div>
              ) : null}

              {importMode === "csv" ? (
                <div className="space-y-2">
                  <select
                    value={csvTeamId}
                    onChange={(e) => setCsvTeamId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Detect team from 3rd CSV column</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        Assign all to: {t.name}
                      </option>
                    ))}
                  </select>
                  <textarea
                    required
                    rows={5}
                    placeholder="Player Name, Role, Team Name (one per line)"
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
                  />
                </div>
              ) : null}

              {importMode === "json_sheets" ? (
                <textarea
                  required
                  rows={5}
                  placeholder='Paste saved_auction_sheets JSON ({ "teams": [...] })'
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
                />
              ) : null}

              {importMode !== "csv" ? (
                <label className="flex items-center gap-2 text-xs font-semibold text-[#DC2626]">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                  />
                  Remove all existing test teams &amp; extra players before importing
                </label>
              ) : null}

              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="mb-2 text-xs font-bold text-[#0F172A]">
                  Career Stats (Auction Baseline)
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Matches</label>
                    <input
                      value={pMatches}
                      onChange={(e) => setPMatches(e.target.value)}
                      placeholder="e.g. 12"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Runs</label>
                    <input
                      value={pRuns}
                      onChange={(e) => setPRuns(e.target.value)}
                      placeholder="e.g. 298"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Strike Rate
                    </label>
                    <input
                      value={pStrikeRate}
                      onChange={(e) => setPStrikeRate(e.target.value)}
                      placeholder="e.g. 185.4"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Highest Score
                    </label>
                    <input
                      value={pHighestScore}
                      onChange={(e) => setPHighestScore(e.target.value)}
                      placeholder="e.g. 74*"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Wickets</label>
                    <input
                      value={pWickets}
                      onChange={(e) => setPWickets(e.target.value)}
                      placeholder="e.g. 14"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">Economy</label>
                    <input
                      value={pEconomy}
                      onChange={(e) => setPEconomy(e.target.value)}
                      placeholder="e.g. 6.8"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Best Bowling
                    </label>
                    <input
                      value={pBestBowling}
                      onChange={(e) => setPBestBowling(e.target.value)}
                      placeholder="e.g. 4/12"
                      className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2563EB] py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "Importing..." : "Run Import"}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
