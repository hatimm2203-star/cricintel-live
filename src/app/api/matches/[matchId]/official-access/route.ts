import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { matches } from "@/lib/db/schema";
import { handleApiError } from "@/lib/http";
import { AuthGuardError, requireAnyScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const validId = z.string().uuid().safeParse(matchId);
    if (!validId.success) {
      throw new AuthGuardError(400, "Invalid matchId");
    }

    const actor = await requireAnyScopedPermission(
      ["scoring.record", "match.toss", "match.finalize", "scoring.approve_override"],
      { scopeType: "match", scopeId: validId.data },
      request.headers,
    );

    const db = getDb();
    const [match] = await db
      .select({
        id: matches.id,
        tournamentId: matches.tournamentId,
        status: matches.status,
        currentInningsNumber: matches.currentInningsNumber,
      })
      .from(matches)
      .where(eq(matches.id, validId.data))
      .limit(1);

    if (!match) {
      throw new AuthGuardError(404, "Match not found");
    }

    return NextResponse.json({
      authorizedUserId: actor.user.id,
      match,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
