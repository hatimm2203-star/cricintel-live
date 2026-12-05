import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getServiceReadiness } from "@/lib/env";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const readiness = getServiceReadiness();
  let databaseReachable: boolean | null = null;
  let databaseError: string | null = null;

  if (readiness.database) {
    try {
      const db = getDb();
      await db.execute(sql`SELECT 1`);
      databaseReachable = true;
    } catch (error) {
      databaseReachable = false;
      databaseError = error instanceof Error ? error.message : "Database ping failed";
    }
  }

  const ok = !readiness.database || databaseReachable === true;

  return NextResponse.json(
    {
      service: "cricintel-live",
      phase: 1,
      ok,
      timestamp: new Date().toISOString(),
      readiness,
      databaseReachable,
      ...(databaseError ? { databaseError } : {}),
    },
    { status: ok ? 200 : 503 },
  );
}
