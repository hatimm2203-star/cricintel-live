"use client";

import { useState } from "react";
import { Upload, UserPlus, Users } from "lucide-react";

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

interface PlayerRow {
  id: string;
  fullName: string;
  displayName: string;
  playingRole: string;
  photoUrl?: string | null;
}

export function TeamsPlayersClient({
  tournaments,
  initialTeams,
  initialPlayers,
}: {
  tournaments: TournamentOption[];
  initialTeams: TeamRow[];
  initialPlayers: PlayerRow[];
}) {
  const [teams, setTeams] = useState(initialTeams);
  const [players, setPlayers] = useState(initialPlayers);
  const [selectedTid, setSelectedTid] = useState(tournaments[0]?.id ?? "");
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeams[0]?.id ?? "");

  const [teamName, setTeamName] = useState("");
  const [teamCode, setTeamCode] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#2563EB");

  const [playerNamesBulk, setPlayerNamesBulk] = useState("");
  const [playerRole, setPlayerRole] = useState<
    "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter"
  >("all_rounder");

  const [uploadType, setUploadType] = useState<"team_logo" | "player_photo">("team_logo");
  const [uploadEntityId, setUploadEntityId] = useState(initialTeams[0]?.id ?? "");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const [filterQuery, setFilterQuery] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction("create_team");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: teamName,
          shortCode: teamCode,
          primaryColor,
          tournamentId: selectedTid || undefined,
        }),
      });
      const data = (await res.json()) as { team?: TeamRow; error?: string };
      if (!res.ok || !data.team) {
        setError(data.error ?? "Failed to create team");
        return;
      }
      setTeams((prev) => [data.team!, ...prev]);
      setSelectedTeamId(data.team.id);
      setTeamName("");
      setTeamCode("");
      setNotice(`Team ${data.team.name} (${data.team.shortCode}) created and enrolled.`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddPlayers(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction("add_players");
    setError(null);
    setNotice(null);
    try {
      const names = playerNamesBulk
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      if (names.length === 0) {
        setError("Enter at least one player name (2+ characters).");
        return;
      }
      const added: PlayerRow[] = [];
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
        const data = (await res.json()) as { player?: PlayerRow; error?: string };
        if (!res.ok || !data.player) {
          setError(data.error ?? `Failed adding ${fullName}`);
          return;
        }
        added.push(data.player);
      }
      setPlayers((prev) => [...added, ...prev]);
      setPlayerNamesBulk("");
      setNotice(`Registered ${added.length} player(s) into squad.`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile || !uploadEntityId) return;
    setBusyAction("upload");
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.set("file", uploadFile);
      form.set("entityType", uploadType);
      form.set("entityId", uploadEntityId);
      if (uploadType === "team_logo") {
        form.set("scopeType", "team");
        form.set("scopeId", uploadEntityId);
      } else if (selectedTid) {
        form.set("scopeType", "tournament");
        form.set("scopeId", selectedTid);
      }
      const res = await fetch("/api/media/upload", { method: "POST", body: form });
      const data = (await res.json()) as { asset?: { blobUrl: string }; error?: string };
      if (!res.ok || !data.asset) {
        setError(data.error ?? "Upload failed");
        return;
      }
      if (uploadType === "team_logo") {
        setTeams((prev) =>
          prev.map((t) =>
            t.id === uploadEntityId ? { ...t, logoUrl: data.asset!.blobUrl } : t,
          ),
        );
      } else {
        setPlayers((prev) =>
          prev.map((p) =>
            p.id === uploadEntityId ? { ...p, photoUrl: data.asset!.blobUrl } : p,
          ),
        );
      }
      setUploadFile(null);
      setNotice(`Media uploaded to Vercel Blob (${data.asset.blobUrl})`);
    } finally {
      setBusyAction(null);
    }
  }

  const q = filterQuery.trim().toLowerCase();
  const filteredTeams = teams.filter(
    (t) =>
      !q ||
      t.name.toLowerCase().includes(q) ||
      t.shortCode.toLowerCase().includes(q),
  );
  const filteredPlayers = players.filter(
    (p) =>
      !q ||
      p.fullName.toLowerCase().includes(q) ||
      p.playingRole.toLowerCase().includes(q),
  );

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

      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
        <label className="block text-xs font-semibold text-[#0F172A]">
          Active Tournament Enrollment Context
        </label>
        <select
          value={selectedTid}
          onChange={(e) => setSelectedTid(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
        >
          <option value="">No tournament filter (Global)</option>
          {tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.format} • {t.status})
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleCreateTeam}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <Users className="h-4 w-4 text-[#2563EB]" />
            Create &amp; Enroll Team
          </h2>
          <input
            required
            placeholder="Team name (e.g. Metro Strikers)"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              maxLength={5}
              placeholder="Code (STR)"
              value={teamCode}
              onChange={(e) => setTeamCode(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
            />
            <input
              type="color"
              aria-label="Team Primary Color"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white p-1"
            />
          </div>
          <button
            type="submit"
            disabled={busyAction === "create_team"}
            className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busyAction === "create_team" ? "Creating Team..." : "Create Team"}
          </button>
        </form>

        <form
          onSubmit={handleAddPlayers}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <UserPlus className="h-4 w-4 text-[#16A34A]" />
            Bulk / Single Squad Add
          </h2>
          <select
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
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
            placeholder="Comma or newline separated names (e.g. Aarav Sharma, Rohan Verma)"
            value={playerNamesBulk}
            onChange={(e) => setPlayerNamesBulk(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
          <select
            value={playerRole}
            onChange={(e) =>
              setPlayerRole(
                e.target.value as "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter",
              )
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            <option value="all_rounder">All-Rounder</option>
            <option value="batter">Batter</option>
            <option value="bowler">Bowler</option>
            <option value="wicketkeeper_batter">Wicketkeeper-Batter</option>
          </select>
          <button
            type="submit"
            disabled={busyAction === "add_players"}
            className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busyAction === "add_players" ? "Adding Players..." : "Add Player(s)"}
          </button>
        </form>

        <form
          onSubmit={handleUpload}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
            <Upload className="h-4 w-4 text-[#D97706]" />
            Upload Crest / Photo
          </h2>
          <select
            value={uploadType}
            onChange={(e) => {
              const next = e.target.value as "team_logo" | "player_photo";
              setUploadType(next);
              setUploadEntityId(
                next === "team_logo" ? (teams[0]?.id ?? "") : (players[0]?.id ?? ""),
              );
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            <option value="team_logo">Team Crest</option>
            <option value="player_photo">Player Headshot</option>
          </select>
          <select
            value={uploadEntityId}
            onChange={(e) => setUploadEntityId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F172A]"
          >
            {(uploadType === "team_logo" ? teams : players).map((item) => (
              <option key={item.id} value={item.id}>
                {"shortCode" in item ? `${item.name} (${item.shortCode})` : item.fullName}
              </option>
            ))}
          </select>
          <input
            type="file"
            accept="image/webp,image/png,image/jpeg,image/avif"
            onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
            className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#0F172A]"
          />
          <button
            type="submit"
            disabled={busyAction === "upload" || !uploadFile || !uploadEntityId}
            className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busyAction === "upload" ? "Uploading..." : "Upload Asset"}
          </button>
        </form>
      </div>

      {/* Directory Search & Lists */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-[#0F172A]">
            Directory ({filteredTeams.length} Teams • {filteredPlayers.length} Players)
          </h2>
          <input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Filter teams or players..."
            className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#0F172A] sm:w-64"
          />
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Teams
            </h3>
            <div className="mt-2 divide-y divide-slate-100">
              {filteredTeams.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-2 text-xs">
                  <div className="flex items-center gap-2.5">
                    {t.logoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={t.logoUrl}
                        alt={t.shortCode}
                        className="h-6 w-6 rounded-full border border-slate-200 object-cover"
                      />
                    ) : (
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ backgroundColor: t.primaryColor }}
                      />
                    )}
                    <span className="font-semibold text-[#0F172A]">{t.name}</span>
                  </div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                    {t.shortCode}
                  </span>
                </div>
              ))}
              {filteredTeams.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No teams match your search.</p>
              ) : null}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Registered Players
            </h3>
            <div className="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto">
              {filteredPlayers.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                  <div className="flex items-center gap-2">
                    {p.photoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={p.photoUrl}
                        alt={p.displayName}
                        className="h-5 w-5 rounded-full border border-slate-200 object-cover"
                      />
                    ) : null}
                    <span className="font-medium text-[#0F172A]">{p.fullName}</span>
                  </div>
                  <span className="rounded bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">
                    {p.playingRole.replace(/_/g, " ")}
                  </span>
                </div>
              ))}
              {filteredPlayers.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">No players match your search.</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
