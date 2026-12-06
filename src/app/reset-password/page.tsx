import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-[#0F172A]">Choose a New Password</h1>
        <p className="mt-1 text-xs text-slate-600">
          Your password must be at least 8 characters long.
        </p>
        <div className="mt-6">
          <ResetPasswordForm token={params.token ?? null} />
        </div>
      </div>
    </main>
  );
}
