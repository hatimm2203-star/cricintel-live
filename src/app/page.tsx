import Link from "next/link";
import { redirect } from "next/navigation";
import { LockKeyhole, ShieldCheck, ArrowRight } from "lucide-react";
import { OperatorAccessDenied } from "@/components/auth/OperatorAccessDenied";
import {
  getServerSessionContext,
  hasAnyOperatorAccess,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function AdminEntryPage() {
  const ctx = await getServerSessionContext();

  if (ctx) {
    if (hasAnyOperatorAccess(ctx.assignments)) {
      redirect("/dashboard");
    }
    return <OperatorAccessDenied email={ctx.user.email} />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-sm font-bold text-white">
            CI
          </span>
          <div>
            <div className="text-lg font-bold tracking-tight text-[#0F172A]">
              CricIntel Admin
            </div>
            <div className="text-xs font-medium text-[#16A34A]">
              ● Authorized Tournament Operations Console
            </div>
          </div>
        </div>

        <h1 className="mt-6 text-xl font-bold text-[#0F172A]">
          Tournament Staff &amp; Operator Portal
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          This workspace is reserved strictly for authorized administrators, scorers,
          umpires, match referees, team managers, and analysts. Public matchday viewing
          is served through the separate public interface.
        </p>

        <div className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-700">
          <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
            <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
            Included Admin Tools
          </div>
          <ul className="space-y-1 pl-6 text-slate-600 list-disc">
            <li>Tournament setup, rules &amp; NRR points table</li>
            <li>Ball-by-ball live scoring, shot zones &amp; no-ball basis AI commentary</li>
            <li>Official YouTube Live broadcast status management</li>
            <li>Read-only AI cricket intelligence &amp; role/audit backups</li>
          </ul>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            <LockKeyhole className="h-3.5 w-3.5" />
            Sign In to Admin Console
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/register"
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-100"
          >
            Register Operator Account
          </Link>
        </div>
      </div>
    </main>
  );
}
