import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { deliveryCorrections } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { publishMatchEvent } from "@/lib/realtime/ably";
import { AuthGuardError, requireScopedPermission } from "@/lib/rbac/server";
import { correctOrUndoDeliveryTransaction } from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

const correctionSchema = z.discriminatedUnion("actionType", [
  z.object({
    actionType: z.literal("undo_latest"),
    inningsId: z.string().uuid(),
    reason: z.string().min(2).max(240).default("Scorer undo latest ball"),
  }),
  z.object({
    actionType: z.literal("edit_delivery"),
    inningsId: z.string().uuid(),
    targetDeliveryId: z.string().uuid(),
    reason: z.string().min(3).max(240),
    patch: z.object({
      runsBatter: z.number().int().min(0).max(12).optional(),
      extraType: z
        .enum(["none", "wide", "noball", "bye", "legbye", "penalty"])
        .optional(),
      runsExtras: z.number().int().min(0).max(12).optional(),
      isWicket: z.boolean().optional(),
      wicketType: z
        .enum([
          "none",
          "bowled",
          "caught",
          "lbw",
          "run_out",
          "stumped",
          "hit_wicket",
          "retired_hurt",
          "retired_out",
          "obstructing_field",
          "timed_out",
        ])
        .optional(),
      dismissedPlayerId: z.string().uuid().nullable().optional(),
      fielderId: z.string().uuid().nullable().optional(),
    }),
  }),
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const validMatchId = z.string().uuid().safeParse(matchId);
    if (!validMatchId.success) {
      throw new AuthGuardError(400, "Invalid matchId");
    }

    await requireScopedPermission(
      "scoring.record",
      { scopeType: "match", scopeId: validMatchId.data },
      request.headers,
    );

    const db = getDb();
    const rows = await db
      .select()
      .from(deliveryCorrections)
      .where(eq(deliveryCorrections.matchId, validMatchId.data))
      .orderBy(desc(deliveryCorrections.createdAt))
      .limit(50);

    return NextResponse.json({ corrections: rows });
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

    const body = correctionSchema.parse(await request.json());
    const permission = body.actionType === "undo_latest" ? "scoring.undo" : "scoring.edit";

    const actor = await requireScopedPermission(
      permission,
      { scopeType: "match", scopeId: validMatchId.data },
      request.headers,
    );

    const { snapshot } = await correctOrUndoDeliveryTransaction({
      matchId: validMatchId.data,
      inningsId: body.inningsId,
      actorUserId: actor.user.id,
      actionType: body.actionType,
      targetDeliveryId:
        body.actionType === "edit_delivery" ? body.targetDeliveryId : undefined,
      reason: body.reason,
      patch: body.actionType === "edit_delivery" ? body.patch : undefined,
      ipAddress: getClientIp(request),
    });

    await publishMatchEvent("score_corrected", snapshot);

    return NextResponse.json({ ok: true, snapshot });
  } catch (error) {
    return handleApiError(error);
  }
}
