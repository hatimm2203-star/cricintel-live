"use client";

import { useState } from "react";
import { Bell } from "lucide-react";

export interface NotificationPrefs {
  matchStart: boolean;
  wicketAlerts: boolean;
  milestones: boolean;
  officialUpdates: boolean;
}

export function NotificationPrefsClient({
  initialPrefs,
}: {
  initialPrefs: NotificationPrefs;
}) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(initialPrefs);
  const [saved, setSaved] = useState(false);

  async function toggle(key: keyof NotificationPrefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setSaved(false);
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences: { [key]: next[key] } }),
    });
    if (res.ok) {
      setSaved(true);
    }
  }

  const items: Array<{ key: keyof NotificationPrefs; label: string }> = [
    { key: "matchStart", label: "Match Start & Toss Alerts" },
    { key: "wicketAlerts", label: "Live Wicket Alerts" },
    { key: "milestones", label: "50s, 100s & 5-Wicket Milestones" },
    { key: "officialUpdates", label: "Official Role & Match Notices" },
  ];

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Bell className="h-4 w-4 text-emerald-400" />
          Notification Preferences
        </div>
        {saved ? <span className="text-[11px] text-emerald-300">Saved</span> : null}
      </div>
      <div className="mt-3 space-y-2">
        {items.map((item) => (
          <label
            key={item.key}
            className="flex cursor-pointer items-center justify-between text-xs text-slate-300"
          >
            <span>{item.label}</span>
            <input
              type="checkbox"
              checked={prefs[item.key]}
              onChange={() => toggle(item.key)}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
