"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, ShieldCheck, UserCheck, UserX } from "lucide-react";

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  isRootSuperAdmin: boolean;
  createdAt: string;
  roles: string[];
}

export function AdminControlClient({
  initialUsers,
  canManageUsers,
}: {
  initialUsers: AdminUserRow[];
  canManageUsers: boolean;
}) {
  const [userList, setUserList] = useState<AdminUserRow[]>(initialUsers);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = userList.filter((u) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q)
    );
  });

  async function toggleUserActive(user: AdminUserRow) {
    setBusyId(user.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          isActive: !user.isActive,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update account status");
        return;
      }
      setUserList((prev) =>
        prev.map((item) =>
          item.id === user.id ? { ...item, isActive: !user.isActive } : item,
        ),
      );
      setNotice(
        `${user.email} is now ${!user.isActive ? "active" : "deactivated"}.`,
      );
    } catch {
      setError("Network error updating user status.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A]">
            Registered Users ({filtered.length})
          </h2>
          <p className="text-xs text-slate-600">
            Inspect accounts, active roles, and manage access across the platform.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name, email, or user ID..."
            className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] py-2 pl-8 pr-3 text-xs text-[#0F172A]"
          />
        </div>
      </div>

      {error ? (
        <div className="mt-4 rounded-lg border border-red-200 bg-[#FEE2E2] px-3 py-2 text-xs font-medium text-[#DC2626]">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4 rounded-lg border border-green-200 bg-[#DCFCE7] px-3 py-2 text-xs font-medium text-[#16A34A]">
          {notice}
        </div>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-3 font-semibold">User</th>
              <th className="py-2 pr-3 font-semibold">Roles</th>
              <th className="py-2 pr-3 font-semibold">Status</th>
              {canManageUsers ? (
                <th className="py-2 text-right font-semibold">Actions</th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((user) => (
              <tr key={user.id}>
                <td className="py-3 pr-3">
                  <div className="font-semibold text-[#0F172A]">
                    {user.name}
                    {user.isRootSuperAdmin ? (
                      <span className="ml-2 inline-flex items-center gap-1 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#D97706]">
                        <ShieldCheck className="h-3 w-3" />
                        Root God Admin
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-slate-600">{user.email}</div>
                  <div className="font-mono text-[10px] text-slate-400">{user.id}</div>
                </td>
                <td className="py-3 pr-3">
                  <div className="flex flex-wrap gap-1">
                    {(user.roles.length > 0 ? user.roles : ["viewer (global)"]).map(
                      (r) => (
                        <span
                          key={r}
                          className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-[#0F172A]"
                        >
                          {r}
                        </span>
                      ),
                    )}
                  </div>
                </td>
                <td className="py-3 pr-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      user.isActive
                        ? "bg-[#DCFCE7] text-[#16A34A]"
                        : "bg-[#FEE2E2] text-[#DC2626]"
                    }`}
                  >
                    {user.isActive ? "Active" : "Suspended"}
                  </span>
                </td>
                {canManageUsers ? (
                  <td className="py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        href={`/admin/roles?userId=${encodeURIComponent(user.id)}`}
                        className="rounded border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#2563EB] hover:bg-slate-100"
                      >
                        Assign Role
                      </Link>
                      {!user.isRootSuperAdmin ? (
                        <button
                          type="button"
                          disabled={busyId === user.id}
                          onClick={() => toggleUserActive(user)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:bg-slate-50 disabled:opacity-50"
                        >
                          {user.isActive ? (
                            <>
                              <UserX className="h-3 w-3 text-[#DC2626]" />
                              Suspend
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3 w-3 text-[#16A34A]" />
                              Activate
                            </>
                          )}
                        </button>
                      ) : null}
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
