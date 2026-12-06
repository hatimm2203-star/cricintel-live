"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: "/reset-password",
      });
      if (res.error) {
        setError(res.error.message ?? "Unable to process password reset request.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Unable to process request right now.");
    } finally {
      setPending(false);
    }
  }

  if (submitted) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-green-200 bg-[#DCFCE7] p-4 text-xs font-medium text-[#16A34A]">
          If an account exists for that email address, a password recovery link has been issued
          and logged in the security audit trail.
        </div>
        <Link
          href="/login"
          className="block text-center text-xs font-semibold text-[#2563EB] hover:underline"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error ? (
        <div className="rounded-lg border border-red-200 bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
          {error}
        </div>
      ) : null}

      <div>
        <label htmlFor="email" className="block text-xs font-semibold text-[#0F172A]">
          Registered email
        </label>
        <input
          id="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#2563EB]"
          placeholder="you@example.com"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
      >
        <Mail className="h-4 w-4" />
        {pending ? "Sending..." : "Send reset instructions"}
      </button>

      <p className="text-center text-xs text-slate-600">
        Remembered it?{" "}
        <Link href="/login" className="font-semibold text-[#2563EB] hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
