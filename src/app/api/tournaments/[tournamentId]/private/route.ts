import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { matches, tournamentRules, tournaments } from "@/lib/db/schema";
import { handleApiError } from "@/lib/http";
import { AuthGuardError, requireAnyScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await context.params;
    const validId = z.string().uuid().safeParse(tournamentId);
    if (!validId.success) {
      throw new AuthGuardError(400, "Invalid tournamentId");
    }

    const actor = await requireAnyScopedPermission(
      ["tournament.manage", "analytics.read_private", "audit.read"],
      { scopeType: "tournament", scopeId: validId.data },
      request.headers,
    );

    const db = getDb();
    const [tournament] = await db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        slug: tournaments.slug,
        season: tournaments.season,
        format: tournaments.format,
        status: tournaments.status,
      })
      .from(tournaments)
      .where(eq(tournaments.id, validId.data))
      .limit(1);

    if (!tournament) {
      throw new AuthGuardError(404, "Tournament not found");
    }

    const [rules] = await db
      .select()
      .from(tournamentRules)
      .where(eq(tournamentRules.tournamentId, validId.data))
      .limit(1);

    const matchRows = await db
      .select({
        id: matches.id,
        matchNumber: matches.matchNumber,
        status: matches.status,
      })
      .from(matches)
      .where(eq(matches.tournamentId, validId.data));

    return NextResponse.json({
      viewerUserId: actor.user.id,
      tournament,
      rules: rules ?? null,
      matchCount: matchRows.length,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
