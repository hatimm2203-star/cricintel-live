"use client";

import { useState } from "react";
import { APP_ROLES, type AppRole, type RoleScopeType } from "@/lib/rbac/permissions";
import { PlusCircle, Trash2 } from "lucide-react";

export interface RoleAssignmentRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: AppRole;
  scopeType: RoleScopeType;
  scopeId: string | null;
}

export function RoleManagementClient({
  initialAssignments,
  tournaments,
  users = [],
  initialTargetUserId = "",
  isSuperAdmin,
}: {
  initialAssignments: RoleAssignmentRow[];
  tournaments: Array<{ id: string; name: string }>;
  users?: Array<{ id: string; name: string; email: string }>;
  initialTargetUserId?: string;
  isSuperAdmin: boolean;
}) {
  const [assignments, setAssignments] = useState<RoleAssignmentRow[]>(initialAssignments);
  const [targetUserId, setTargetUserId] = useState(initialTargetUserId);
  const [role, setRole] = useState<AppRole>("scorer");
  const [scopeType, setScopeType] = useState<RoleScopeType>(
    isSuperAdmin ? "global" : "tournament",
  );
  const [scopeId, setScopeId] = useState(tournaments[0]?.id ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshList() {
    const query =
      scopeType === "global"
        ? "scopeType=global"
        : `scopeType=${scopeType}&scopeId=${encodeURIComponent(scopeId)}`;
    const res = await fetch(`/api/admin/roles?${query}`);
    if (res.ok) {
      const data = (await res.json()) as { assignments: RoleAssignmentRow[] };
      setAssignments(data.assignments);
    }
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId: targetUserId.trim(),
          role,
          scopeType,
          scopeId: scopeType === "global" ? null : scopeId.trim(),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Failed to assign role");
        return;
      }
      setMessage("Role assignment recorded and logged.");
      setTargetUserId("");
      await refreshList();
    } catch {
      setError("Network error while assigning role.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(assignmentId: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(
      `/api/admin/roles?assignmentId=${encodeURIComponent(assignmentId)}`,
      { method: "DELETE" },
    );
    if (!res.ok) {
      const body = (await res.json()) as { error?: string };
      setError(body.error ?? "Unable to revoke assignment");
      return;
    }
    setMessage("Role revoked and logged.");
    setAssignments((prev) => prev.filter((item) => item.id !== assignmentId));
  }

  return (
    <div className="space-y-8">
      <form
        onSubmit={handleAssign}
        className="rounded-xl border border-slate-800 bg-slate-900/70 p-6"
      >
        <h2 className="text-sm font-semibold text-white">Grant Scoped Role</h2>
        {error ? (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        ) : null}
        {message ? (
          <div className="mt-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {message}
          </div>
        ) : null}

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs text-slate-400">Target User</label>
            {users.length > 0 ? (
              <select
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Select user...</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                required
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                placeholder="user id..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            )}
          </div>

          <div>
            <label className="block text-xs text-slate-400">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AppRole)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {APP_ROLES.filter((r) => isSuperAdmin || r !== "super_admin").map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400">Scope Level</label>
            <select
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value as RoleScopeType)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {isSuperAdmin ? <option value="global">global</option> : null}
              <option value="tournament">tournament</option>
              <option value="team">team</option>
              <option value="match">match</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400">Scope Target UUID</label>
            <input
              type="text"
              disabled={scopeType === "global"}
              value={scopeType === "global" ? "" : scopeId}
              onChange={(e) => setScopeId(e.target.value)}
              placeholder={scopeType === "global" ? "Not required for global" : "UUID..."}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white disabled:opacity-40"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          {busy ? "Assigning..." : "Assign role"}
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Scope</th>
              <th className="px-4 py-3">Target ID</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {assignments.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3">
                  <div className="font-medium text-white">{row.userName}</div>
                  <div className="text-[11px] text-slate-400">{row.userEmail}</div>
                </td>
                <td className="px-4 py-3">
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                    {row.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-300">{row.scopeType}</td>
                <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                  {row.scopeId ?? "platform"}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleRevoke(row.id)}
                    className="inline-flex items-center gap-1 rounded border border-rose-500/40 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3 w-3" />
                    Revoke
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
