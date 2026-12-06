import Link from "next/link";
import { ADMIN_NAV_ITEMS, type AdminNavSection } from "./admin-nav";

export function AdminPageLoadingSkeleton({
  activeKey,
  title,
}: {
  activeKey: AdminNavSection["key"];
  title: string;
}) {
  return (
    <div className="min-h-screen bg-[#F1F5F9] text-[#0F172A]">
      <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col bg-white shadow-xs lg:flex-row">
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
              const isActive = activeKey === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition ${
                    isActive
                      ? "bg-[#DBEAFE] font-semibold text-[#2563EB]"
                      : "font-medium text-[#0F172A] hover:bg-slate-200/60"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>
                    {idx + 1}. {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col bg-white">
          <div className="h-0.5 w-full animate-pulse bg-[#2563EB]" />
          <header className="border-b border-slate-200 bg-white px-6 py-5">
            <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">{title}</h1>
            <div className="mt-2 h-3.5 w-64 animate-pulse rounded bg-slate-200" />
          </header>
          <main className="flex-1 space-y-4 p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-xl border border-slate-200 bg-[#F8FAFC]"
                />
              ))}
            </div>
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-[#F8FAFC]" />
          </main>
        </div>
      </div>
    </div>
  );
}
