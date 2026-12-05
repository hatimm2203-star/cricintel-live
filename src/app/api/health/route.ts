import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getServiceReadiness } from "@/lib/env";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const readiness = getServiceReadiness();
  let databaseReachable: boolean | null = null;

  if (readiness.database) {
    try {
      const db = getDb();
      await db.execute(sql`SELECT 1`);
      databaseReachable = true;
    } catch {
      databaseReachable = false;
    }
  }

  const ok = !readiness.database || databaseReachable === true;

  return NextResponse.json(
    {
      service: "cricintel-live",
      phase: 9,
      ok,
      timestamp: new Date().toISOString(),
      readiness,
      databaseReachable,
    },
    { status: ok ? 200 : 503 },
  );
}
