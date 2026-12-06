import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export default function ForgotPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/login" className="text-xs font-semibold text-[#2563EB] hover:underline">
          ← Back to login
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-[#0F172A]">Password Recovery</h1>
        <p className="mt-1 text-xs text-slate-600">
          Enter your email to generate a time-limited password reset token.
        </p>
        <div className="mt-6">
          <ForgotPasswordForm />
        </div>
      </div>
    </main>
  );
}
