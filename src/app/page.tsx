import { getServiceReadiness } from "@/lib/env";
import { ShieldCheck, Database, HardDrive, Radio, Activity } from "lucide-react";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const readiness = getServiceReadiness();

  const checks = [
    {
      label: "Neon Serverless PostgreSQL",
      key: "DATABASE_URL",
      ready: readiness.database,
      icon: Database,
      detail: readiness.database ? "Configured" : "Awaiting DATABASE_URL",
    },
    {
      label: "Better Auth Session Engine",
      key: "BETTER_AUTH_SECRET",
      ready: readiness.authSecret,
      icon: ShieldCheck,
      detail: readiness.authSecret ? "Secret provisioned" : "Awaiting BETTER_AUTH_SECRET",
    },
    {
      label: "Vercel Blob Media Store",
      key: "BLOB_READ_WRITE_TOKEN",
      ready: readiness.blob,
      icon: HardDrive,
      detail: readiness.blob ? "Connected (cricintel-live-blob)" : "Awaiting BLOB_READ_WRITE_TOKEN",
    },
    {
      label: "Ably Pub/Sub Realtime",
      key: "ABLY_API_KEY",
      ready: readiness.ably,
      icon: Radio,
      detail: readiness.ably ? "Configured" : "Awaiting ABLY_API_KEY",
    },
  ];

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="mb-8 inline-flex w-fit items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-medium text-emerald-300">
        <Activity className="h-3.5 w-3.5" />
        Phase 1 Foundation — Clean Greenfield Build
      </div>

      <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
        CricIntel Live
      </h1>
      <p className="mt-4 max-w-2xl text-base text-slate-300">
        Independent cricket tournament governance, offline-resilient transactional ball-by-ball
        scoring, and real-time fan match center built on Neon Serverless PostgreSQL, Better Auth,
        Vercel Blob, and Ably.
      </p>

      <section className="mt-10 grid gap-4 sm:grid-cols-2">
        {checks.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.key}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Icon className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white">{item.label}</h2>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    item.ready
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {item.ready ? "Ready" : "Pending"}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">{item.detail}</p>
              <code className="mt-2 block text-[11px] text-slate-500">{item.key}</code>
            </div>
          );
        })}
      </section>
    </main>
  );
}
