import { ShieldAlert } from "lucide-react";
import { SignOutButton } from "@/components/auth/SignOutButton";

export function OperatorAccessDenied({
  email,
  reason,
}: {
  email?: string;
  reason?: string;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-6">
      <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <ShieldAlert className="mx-auto h-10 w-10 text-[#DC2626]" />
        <h1 className="mt-4 text-xl font-bold text-[#0F172A]">
          403 — Operator Access Required
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          {reason ??
            "The CricIntel Admin Application is restricted exclusively to authorized tournament staff and operators."}
        </p>
        {email ? (
          <p className="mt-2 text-xs text-slate-500">
            Signed in as <span className="font-semibold text-[#0F172A]">{email}</span>
          </p>
        ) : null}
        <div className="mt-6 flex justify-center">
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
