import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { generateMatchInsight } from "@/lib/ai/insights";
import { getDb } from "@/lib/db";
import { aiInsights, auditLogs } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireAnyScopedPermission } from "@/lib/rbac/server";
import { buildMatchScorecardSnapshot } from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const validMatchId = z.string().uuid().safeParse(matchId);
    if (!validMatchId.success) {
      throw new AuthGuardError(400, "Invalid matchId");
    }

    const db = getDb();
    const [latest] = await db
      .select()
      .from(aiInsights)
      .where(eq(aiInsights.matchId, validMatchId.data))
      .orderBy(desc(aiInsights.generatedAt))
      .limit(1);

    return NextResponse.json({ insight: latest ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const validMatchId = z.string().uuid().safeParse(matchId);
    if (!validMatchId.success) {
      throw new AuthGuardError(400, "Invalid matchId");
    }

    const actor = await requireAnyScopedPermission(
      ["ai.request_team_insight", "tournament.manage", "scoring.record"],
      { scopeType: "match", scopeId: validMatchId.data },
      request.headers,
    );

    const rawBody = await request.json().catch(() => ({}));
    const body = z
      .object({ prompt: z.string().max(400).optional() })
      .safeParse(rawBody);

    const db = getDb();
    const snapshot = await buildMatchScorecardSnapshot(db, validMatchId.data);
    const insightPayload = await generateMatchInsight(
      snapshot,
      body.success ? body.data.prompt : undefined,
    );

    const [saved] = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(aiInsights)
        .values({
          matchId: validMatchId.data,
          insightType: "match_summary",
          promptVersion: "v1-read-only",
          contentJson: insightPayload as unknown as Record<string, unknown>,
          generatedBy: actor.user.id,
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "ai.insight_generated",
        resourceType: "match",
        resourceId: validMatchId.data,
        metadataJson: { source: insightPayload.source },
        ipAddress: getClientIp(request),
      });

      return [row];
    });

    return NextResponse.json({ insight: saved }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
