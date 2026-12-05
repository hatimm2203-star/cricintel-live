import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getServerSessionContext } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const ctx = await getServerSessionContext();
  if (ctx) {
    redirect("/dashboard");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-xl">
        <Link href="/" className="text-xs font-medium text-emerald-400 hover:text-emerald-300">
          ← CricIntel Live
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-white">Create account</h1>
        <p className="mt-1 text-xs text-slate-400">
          Accounts start with Viewer access; Tournament & Platform admins grant official roles.
        </p>
        <div className="mt-6">
          <RegisterForm />
        </div>
      </div>
    </main>
  );
}
