import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-xl">
        <Link href="/login" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
          ← Back to login
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-white">Password recovery</h1>
        <p className="mt-1 text-xs text-slate-400">
          Enter your email to generate a time-limited password reset token.
        </p>
        <div className="mt-6">
          <ForgotPasswordForm />
        </div>
      </div>
    </main>
  );
}
