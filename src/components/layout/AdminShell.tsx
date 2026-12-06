"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { ADMIN_NAV_ITEMS, type AdminNavSection } from "./admin-nav";

export type { AdminNavSection };

export function AdminShell({
  user,
  isSuperAdmin = false,
  simpleMode = false,
  activeKey,
  title,
  subtitle,
  actions,
  children,
}: {
  user: { name: string; email: string };
  isSuperAdmin?: boolean;
  simpleMode?: boolean;
  activeKey?: AdminNavSection["key"];
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "/dashboard";
  const router = useRouter();
  const [pendingNav, setPendingNav] = useState<{ href: string; fromPathname: string } | null>(
    null,
  );
  const pendingHref =
    pendingNav && pendingNav.fromPathname === pathname ? pendingNav.href : null;

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-[#0F172A]">
      <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col bg-white shadow-xs lg:flex-row">
        {/* Sidebar Navigation (8 Admin Sections) */}
        <aside className="w-full shrink-0 border-b border-slate-200 bg-[#F8FAFC] lg:flex lg:w-64 lg:flex-col lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-xs font-bold text-white">
                CI
              </span>
              <div>
                <div className="text-sm font-bold tracking-tight text-[#0F172A]">
                  CricIntel Admin
                </div>
                <div className="text-[11px] font-medium text-[#16A34A]">
                  ● Operator Console
                </div>
              </div>
            </Link>
            <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#D97706]">
              Admin
            </span>
          </div>

          <nav
            aria-label="Main Admin Navigation"
            className="flex gap-1 overflow-x-auto p-3 lg:flex-col lg:overflow-visible"
          >
            {ADMIN_NAV_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              const isRouteActive = activeKey
                ? activeKey === item.key
                : item.matchesPath(pathname);
              const isPending = pendingHref === item.href;
              const isHighlighted = pendingHref ? isPending : isRouteActive;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  prefetch={true}
                  onMouseEnter={() => router.prefetch(item.href)}
                  onClick={() => {
                    if (!isRouteActive) {
                      setPendingNav({ href: item.href, fromPathname: pathname });
                    }
                  }}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition ${
                    isHighlighted
                      ? "bg-[#DBEAFE] font-semibold text-[#2563EB]"
                      : "font-medium text-[#0F172A] hover:bg-slate-200/60"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>
                    {idx + 1}. {item.label}
                  </span>
                  {isPending ? (
                    <Loader2 className="ml-auto h-3.5 w-3.5 shrink-0 animate-spin text-[#2563EB]" />
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-4 lg:mt-auto">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-[#0F172A]">
                  {user.name}
                </span>
                {isSuperAdmin ? (
                  <span className="shrink-0 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#D97706]">
                    Super Admin
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-500">
                {user.email}
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                <span className="text-[11px] font-medium text-[#16A34A]">
                  {simpleMode ? "● Quick Mode" : "● Strict RBAC"}
                </span>
                <SignOutButton />
              </div>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col bg-white">
          {pendingHref ? <div className="h-0.5 w-full animate-pulse bg-[#2563EB]" /> : null}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-5">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>
              ) : null}
            </div>
            {actions ? (
              <div className="flex flex-wrap items-center gap-2">{actions}</div>
            ) : null}
          </header>

          <main className="flex-1 p-5 sm:p-7">{children}</main>
        </div>
      </div>
    </div>
  );
}
