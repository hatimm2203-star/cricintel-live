import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-xl">
        <h1 className="text-2xl font-bold text-white">Choose a new password</h1>
        <p className="mt-1 text-xs text-slate-400">
          Your password must be at least 8 characters long.
        </p>
        <div className="mt-6">
          <ResetPasswordForm token={params.token ?? null} />
        </div>
      </div>
    </main>
  );
}
