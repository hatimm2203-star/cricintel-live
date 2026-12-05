import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { auditLogs, users } from "@/lib/db/schema";
import { handleApiError } from "@/lib/http";
import { AuthGuardError, requireScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawTid = url.searchParams.get("tournamentId");
    const tournamentId = rawTid ? z.string().uuid().parse(rawTid) : null;

    await requireScopedPermission(
      "audit.read",
      tournamentId
        ? { scopeType: "tournament", scopeId: tournamentId }
        : { scopeType: "global" },
      request.headers,
    );

    const db = getDb();
    const baseQuery = db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        resourceType: auditLogs.resourceType,
        resourceId: auditLogs.resourceId,
        metadataJson: auditLogs.metadataJson,
        createdAt: auditLogs.createdAt,
        actorName: users.name,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id));

    const logs = tournamentId
      ? await baseQuery
          .where(eq(auditLogs.resourceId, tournamentId))
          .orderBy(desc(auditLogs.createdAt))
          .limit(80)
      : await baseQuery.orderBy(desc(auditLogs.createdAt)).limit(80);

    return NextResponse.json({ logs });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return handleApiError(new AuthGuardError(400, "Invalid tournamentId"));
    }
    return handleApiError(error);
  }
}
