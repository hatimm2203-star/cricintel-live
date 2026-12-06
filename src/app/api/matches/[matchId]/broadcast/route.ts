import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { auditLogs, matches } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { publishMatchEvent } from "@/lib/realtime/ably";
import {
  AuthGuardError,
  requireAnyScopedPermission,
} from "@/lib/rbac/server";
import { buildMatchScorecardSnapshot } from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

const broadcastUpdateSchema = z.object({
  youtubeLiveUrl: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const parsed = new URL(val);
          return parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          return false;
        }
      },
      { message: "Please enter a valid http(s) YouTube broadcast URL" },
    ),
  youtubeBroadcastStatus: z.enum(["scheduled", "live", "ended"]).optional(),
});

export async function PATCH(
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
      ["match.status_update", "fixture.manage", "tournament.manage", "scoring.record"],
      { scopeType: "match", scopeId: validMatchId.data },
      request.headers,
    );

    const body = broadcastUpdateSchema.parse(await request.json());
    const db = getDb();

    const normalizedUrl =
      body.youtubeLiveUrl === undefined
        ? undefined
        : body.youtubeLiveUrl && body.youtubeLiveUrl.length > 0
          ? body.youtubeLiveUrl
          : null;

    const [updated] = await db
      .update(matches)
      .set({
        ...(normalizedUrl !== undefined ? { youtubeLiveUrl: normalizedUrl } : {}),
        ...(body.youtubeBroadcastStatus
          ? { youtubeBroadcastStatus: body.youtubeBroadcastStatus }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(matches.id, validMatchId.data))
      .returning();

    if (!updated) {
      throw new AuthGuardError(404, "Match not found");
    }

    await db.insert(auditLogs).values({
      actorUserId: actor.user.id,
      action: "match.broadcast_updated",
      resourceType: "match",
      resourceId: validMatchId.data,
      metadataJson: {
        youtubeBroadcastStatus: updated.youtubeBroadcastStatus,
        hasYoutubeLiveUrl: Boolean(updated.youtubeLiveUrl),
      },
      ipAddress: getClientIp(request),
    });

    const snapshot = await buildMatchScorecardSnapshot(db, validMatchId.data);
    await publishMatchEvent("match_state_changed", snapshot);

    return NextResponse.json({
      ok: true,
      match: {
        id: updated.id,
        youtubeLiveUrl: updated.youtubeLiveUrl,
        youtubeBroadcastStatus: updated.youtubeBroadcastStatus,
      },
      snapshot,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
