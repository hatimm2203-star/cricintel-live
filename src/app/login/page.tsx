import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getServerSessionContext } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const ctx = await getServerSessionContext();
  if (ctx) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const nextPath = params.next ?? "/dashboard";

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-xl">
        <Link href="/" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
          ← CricIntel Live
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-white">Sign in</h1>
        <p className="mt-1 text-xs text-slate-400">
          Access your tournament desk, scorer console, or team dashboard.
        </p>
        <div className="mt-6">
          <LoginForm nextPath={nextPath} />
        </div>
      </div>
    </main>
  );
}
