"use client";

import { useState } from "react";
import { PlusCircle, Upload, Users, CalendarPlus } from "lucide-react";

interface SimpleTournament {
  id: string;
  name: string;
  format: string;
  status: string;
}

interface SimpleTeam {
  id: string;
  name: string;
  shortCode: string;
}

interface SimplePlayer {
  id: string;
  fullName: string;
  displayName: string;
}

export function TournamentConsoleClient({
  initialTournaments,
  initialTeams,
  initialPlayers,
  canCreateTournament,
}: {
  initialTournaments: SimpleTournament[];
  initialTeams: SimpleTeam[];
  initialPlayers: SimplePlayer[];
  canCreateTournament: boolean;
}) {
  const [tournaments, setTournaments] = useState(initialTournaments);
  const [teams, setTeams] = useState(initialTeams);
  const [players, setPlayers] = useState(initialPlayers);

  const [selectedTid, setSelectedTid] = useState(initialTournaments[0]?.id ?? "");
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeams[0]?.id ?? "");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Tournament state (slug auto-generated from name + season)
  const [tName, setTName] = useState("");
  const [tSeason, setTSeason] = useState("2026");
  const [tFormat, setTFormat] = useState<"T20" | "ODI" | "T10" | "Custom">("T20");
  const [tOvers, setTOvers] = useState(20);

  // Create Team state
  const [teamName, setTeamName] = useState("");
  const [teamCode, setTeamCode] = useState("");

  // Quick Add Players (supports single name or comma/newline-separated list)
  const [playerNamesBulk, setPlayerNamesBulk] = useState("");
  const [playerRole, setPlayerRole] = useState<
    "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter"
  >("all_rounder");

  // Schedule Match state
  const [homeTeamId, setHomeTeamId] = useState(initialTeams[0]?.id ?? "");
  const [awayTeamId, setAwayTeamId] = useState(initialTeams[1]?.id ?? initialTeams[0]?.id ?? "");
  const [venue, setVenue] = useState("Main Cricket Ground");
  const [matchNumber, setMatchNumber] = useState(2);
  const [lastMatchId, setLastMatchId] = useState<string | null>(null);

  // Blob Media Upload state
  const [uploadEntityType, setUploadEntityType] = useState<"team_logo" | "player_photo">(
    "team_logo",
  );
  const [uploadEntityId, setUploadEntityId] = useState(initialTeams[0]?.id ?? "");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  async function handleCreateTournament(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const autoSlug =
      `${tName}-${tSeason}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 72) || `cup-${Date.now()}`;
    const res = await fetch("/api/tournaments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tName,
        slug: autoSlug,
        season: tSeason,
        format: tFormat,
        status: "active",
        oversPerInnings: Number(tOvers),
      }),
    });
    const data = (await res.json()) as { tournament?: SimpleTournament; error?: string };
    if (!res.ok || !data.tournament) {
      setError(data.error ?? "Failed to create tournament");
      return;
    }
    setTournaments((prev) => [data.tournament!, ...prev]);
    setSelectedTid(data.tournament.id);
    setTName("");
    setNotice(`Created tournament ${data.tournament.name}`);
  }

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: teamName,
        shortCode: teamCode,
        tournamentId: selectedTid || undefined,
      }),
    });
    const data = (await res.json()) as { team?: SimpleTeam; error?: string };
    if (!res.ok || !data.team) {
      setError(data.error ?? "Failed to create team");
      return;
    }
    setTeams((prev) => [...prev, data.team!]);
    setSelectedTeamId(data.team.id);
    setTeamName("");
    setTeamCode("");
    setNotice(`Created & enrolled team ${data.team.name} (${data.team.shortCode})`);
  }

  async function handleCreatePlayer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const names = playerNamesBulk
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);

    if (names.length === 0) {
      setError("Enter at least one player name (2+ characters).");
      return;
    }

    const added: SimplePlayer[] = [];
    for (const fullName of names) {
      const res = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          displayName: fullName,
          playingRole: playerRole,
          tournamentId: selectedTid || undefined,
          teamId: selectedTeamId || undefined,
        }),
      });
      const data = (await res.json()) as { player?: SimplePlayer; error?: string };
      if (!res.ok || !data.player) {
        setError(data.error ?? `Failed adding ${fullName}`);
        return;
      }
      added.push(data.player);
    }

    setPlayers((prev) => [...prev, ...added]);
    setPlayerNamesBulk("");
    setNotice(`Registered ${added.length} player(s) into squad`);
  }

  async function handleCreateMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTid) return;
    setError(null);
    setNotice(null);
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
    const data = (await res.json()) as { match?: { id: string; matchNumber: number }; error?: string };
    if (!res.ok || !data.match) {
      setError(data.error ?? "Failed to schedule fixture");
      return;
    }
    setLastMatchId(data.match.id);
    setNotice(`Scheduled Match #${data.match.matchNumber}`);
    setMatchNumber((n) => n + 1);
  }

  async function handleStatusChange(nextStatus: string) {
    if (!selectedTid) return;
    setError(null);
    setNotice(null);
    const res = await fetch("/api/tournaments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tournamentId: selectedTid,
        status: nextStatus,
      }),
    });
    const data = (await res.json()) as { tournament?: SimpleTournament; error?: string };
    if (!res.ok || !data.tournament) {
      setError(data.error ?? "Failed to update tournament status");
      return;
    }
    setTournaments((prev) =>
      prev.map((t) => (t.id === selectedTid ? { ...t, status: data.tournament!.status } : t)),
    );
    setNotice(`Tournament status updated to ${data.tournament.status}`);
  }

  async function handleRecomputeStandings() {
    if (!selectedTid) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/tournaments/${selectedTid}/standings`, {
      method: "POST",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to recompute standings");
      return;
    }
    setNotice("Points table and NRR recomputed cleanly.");
  }

  async function handleBlobUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile || !uploadEntityId) return;
    setError(null);
    setNotice(null);

    const form = new FormData();
    form.set("file", uploadFile);
    form.set("entityType", uploadEntityType);
    form.set("entityId", uploadEntityId);
    if (uploadEntityType === "team_logo") {
      form.set("scopeType", "team");
      form.set("scopeId", uploadEntityId);
    } else if (selectedTid) {
      form.set("scopeType", "tournament");
      form.set("scopeId", selectedTid);
    }

    const res = await fetch("/api/media/upload", {
      method: "POST",
      body: form,
    });
    const data = (await res.json()) as { asset?: { blobUrl: string }; error?: string };
    if (!res.ok || !data.asset) {
      setError(data.error ?? "Media upload failed");
      return;
    }
    setUploadFile(null);
    setNotice(`Uploaded asset to Vercel Blob (${data.asset.blobUrl})`);
  }

  return (
    <div className="space-y-8">
      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-emerald-200">
          <span>{notice}</span>
          {lastMatchId ? (
            <a
              href={`/scorer/${lastMatchId}`}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Open Scorer Desk →
            </a>
          ) : null}
        </div>
      ) : null}

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-60 flex-1">
            <label className="block text-xs font-medium text-slate-400">
              Active Tournament Context
            </label>
            <select
              value={selectedTid}
              onChange={(e) => setSelectedTid(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.format} • {t.status})
                </option>
              ))}
            </select>
          </div>

          {selectedTid ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Tournament Status"
                value={tournaments.find((t) => t.id === selectedTid)?.status ?? "active"}
                onChange={(e) => handleStatusChange(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="draft">Draft</option>
                <option value="registration">Registration</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
              <button
                type="button"
                onClick={handleRecomputeStandings}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-slate-800"
              >
                Recompute NRR Table
              </button>
              <a
                href={`/tournaments/${selectedTid}`}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                View Tournament →
              </a>
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {canCreateTournament ? (
          <form
            onSubmit={handleCreateTournament}
            className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <PlusCircle className="h-4 w-4 text-emerald-400" />
              Create Tournament
            </h2>
            <input
              required
              placeholder="Tournament name (e.g. Weekend Champions T20)"
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-3 gap-3">
              <input
                required
                placeholder="Season"
                value={tSeason}
                onChange={(e) => setTSeason(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <select
                value={tFormat}
                onChange={(e) => setTFormat(e.target.value as "T20" | "ODI" | "T10" | "Custom")}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="T20">T20</option>
                <option value="ODI">ODI</option>
                <option value="T10">T10</option>
                <option value="Custom">Custom</option>
              </select>
              <input
                type="number"
                min={1}
                max={50}
                value={tOvers}
                onChange={(e) => setTOvers(Number(e.target.value))}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Create Tournament
            </button>
          </form>
        ) : null}

        <form
          onSubmit={handleCreateTeam}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Users className="h-4 w-4 text-emerald-400" />
            Create & Enroll Team
          </h2>
          <input
            required
            placeholder="Team name"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <input
            required
            maxLength={5}
            placeholder="Short code (e.g. TITANS)"
            value={teamCode}
            onChange={(e) => setTeamCode(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Create Team
          </button>
        </form>

        <form
          onSubmit={handleCreatePlayer}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <h2 className="text-sm font-semibold text-white">
            Add Players to Squad (1 or Comma-Separated)
          </h2>
          <select
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.shortCode})
              </option>
            ))}
          </select>
          <textarea
            required
            rows={2}
            placeholder="e.g. Aarav Sharma, Rohan Verma, Kabir Khan"
            value={playerNamesBulk}
            onChange={(e) => setPlayerNamesBulk(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <select
            value={playerRole}
            onChange={(e) =>
              setPlayerRole(
                e.target.value as "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter",
              )
            }
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            <option value="all_rounder">All-Rounder (Default)</option>
            <option value="batter">Batter</option>
            <option value="bowler">Bowler</option>
            <option value="wicketkeeper_batter">Wicketkeeper-Batter</option>
          </select>
          <button
            type="submit"
            className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Add Player(s) to Squad
          </button>
        </form>

        <form
          onSubmit={handleCreateMatch}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <CalendarPlus className="h-4 w-4 text-emerald-400" />
            Schedule Fixture
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={homeTeamId}
              onChange={(e) => setHomeTeamId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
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
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  Away: {t.shortCode}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder="Venue"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              min={1}
              value={matchNumber}
              onChange={(e) => setMatchNumber(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Schedule Match
          </button>
        </form>
      </div>

      <form
        onSubmit={handleBlobUpload}
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Upload className="h-4 w-4 text-emerald-400" />
          Upload Team Crest or Player Photo (Vercel Blob, max 2 MB)
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <select
            value={uploadEntityType}
            onChange={(e) => {
              const next = e.target.value as "team_logo" | "player_photo";
              setUploadEntityType(next);
              setUploadEntityId(
                next === "team_logo" ? (teams[0]?.id ?? "") : (players[0]?.id ?? ""),
              );
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            <option value="team_logo">Team Logo</option>
            <option value="player_photo">Player Photo</option>
          </select>

          <select
            value={uploadEntityId}
            onChange={(e) => setUploadEntityId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            {(uploadEntityType === "team_logo" ? teams : players).map((item) => (
              <option key={item.id} value={item.id}>
                {"shortCode" in item ? `${item.name} (${item.shortCode})` : item.fullName}
              </option>
            ))}
          </select>

          <input
            type="file"
            accept="image/webp,image/png,image/jpeg,image/avif"
            onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300"
          />
        </div>
        <button
          type="submit"
          disabled={!uploadFile || !uploadEntityId}
          className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          Upload to Vercel Blob
        </button>
      </form>
    </div>
  );
}
