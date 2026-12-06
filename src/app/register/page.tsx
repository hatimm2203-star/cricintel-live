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
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="text-xs font-semibold text-[#2563EB] hover:underline">
          ← CricIntel Admin
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-[#0F172A]">Create Operator Account</h1>
        <p className="mt-1 text-xs text-slate-600">
          Register an authorized tournament staff or scorer account.
        </p>
        <div className="mt-6">
          <RegisterForm />
        </div>
      </div>
    </main>
  );
}
