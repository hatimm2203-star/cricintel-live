"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm({ token }: { token: string | null }) {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [pending, setPending] = useState(false);

  if (!token) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-amber-200 bg-[#FEF3C7] p-4 text-xs font-medium text-[#D97706]">
          Missing or invalid password reset token. Please request a fresh recovery link.
        </div>
        <Link
          href="/forgot-password"
          className="block text-center text-xs font-semibold text-[#2563EB] hover:underline"
        >
          Request new reset link
        </Link>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setPending(true);
    try {
      const res = await authClient.resetPassword({
        newPassword,
        token: token!,
      });
      if (res.error) {
        setError(res.error.message ?? "Reset link expired or invalid.");
        return;
      }
      setSuccess(true);
      setTimeout(() => {
        router.push("/login");
      }, 1500);
    } catch {
      setError("Failed to reset password.");
    } finally {
      setPending(false);
    }
  }

  if (success) {
    return (
      <div className="rounded-lg border border-green-200 bg-[#DCFCE7] p-4 text-xs font-medium text-[#16A34A]">
        Password updated successfully. Redirecting to login...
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
        <label htmlFor="newPassword" className="block text-xs font-semibold text-[#0F172A]">
          New password
        </label>
        <input
          id="newPassword"
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#2563EB]"
        />
      </div>

      <div>
        <label htmlFor="confirmPassword" className="block text-xs font-semibold text-[#0F172A]">
          Confirm new password
        </label>
        <input
          id="confirmPassword"
          type="password"
          required
          minLength={8}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A] outline-none focus:border-[#2563EB]"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
      >
        <KeyRound className="h-4 w-4" />
        {pending ? "Updating password..." : "Reset password"}
      </button>
    </form>
  );
}
