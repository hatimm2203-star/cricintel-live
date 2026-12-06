import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp, handleApiError } from "@/lib/http";
import { publishMatchEvent } from "@/lib/realtime/ably";
import { AuthGuardError, requireScopedPermission } from "@/lib/rbac/server";
import {
  ScoringConflictError,
  recordDeliveryTransaction,
} from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

const recordDeliverySchema = z.object({
  inningsId: z.string().uuid(),
  idempotencyKey: z.string().min(8).max(128),
  expectedSequenceNumber: z.number().int().min(1),
  strikerId: z.string().uuid(),
  nonStrikerId: z.string().uuid(),
  bowlerId: z.string().uuid(),
  runsBatter: z.number().int().min(0).max(12),
  extraType: z.enum(["none", "wide", "noball", "bye", "legbye", "penalty"]).default("none"),
  runsExtras: z.number().int().min(0).max(12).default(0),
  isWicket: z.boolean().default(false),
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
    .default("none"),
  dismissedPlayerId: z.string().uuid().nullable().optional(),
  fielderId: z.string().uuid().nullable().optional(),
  nextBatterId: z.string().uuid().nullable().optional(),
  pitchX: z.number().min(-100).max(100).nullable().optional(),
  pitchY: z.number().min(-100).max(100).nullable().optional(),
  shotZone: z.string().max(40).nullable().optional(),
  noBallReason: z.string().max(80).nullable().optional(),
  clientRecordedAt: z.string().datetime().nullable().optional(),
});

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

    const actor = await requireScopedPermission(
      "scoring.record",
      { scopeType: "match", scopeId: validMatchId.data },
      request.headers,
    );

    const body = recordDeliverySchema.parse(await request.json());

    const result = await recordDeliveryTransaction({
      matchId: validMatchId.data,
      inningsId: body.inningsId,
      actorUserId: actor.user.id,
      idempotencyKey: body.idempotencyKey,
      expectedSequenceNumber: body.expectedSequenceNumber,
      strikerId: body.strikerId,
      nonStrikerId: body.nonStrikerId,
      bowlerId: body.bowlerId,
      runsBatter: body.runsBatter,
      extraType: body.extraType,
      runsExtras: body.runsExtras,
      isWicket: body.isWicket,
      wicketType: body.wicketType,
      dismissedPlayerId: body.dismissedPlayerId ?? null,
      fielderId: body.fielderId ?? null,
      nextBatterId: body.nextBatterId ?? null,
      pitchX: body.pitchX ?? null,
      pitchY: body.pitchY ?? null,
      shotZone: body.shotZone ?? null,
      noBallReason: body.noBallReason ?? null,
      clientRecordedAt: body.clientRecordedAt ?? null,
      ipAddress: getClientIp(request),
    });

    if (!result.duplicate) {
      await publishMatchEvent("ball_recorded", result.snapshot);
    }

    return NextResponse.json(
      {
        ok: true,
        duplicate: result.duplicate,
        deliveryId: result.deliveryId,
        sequenceNumber: result.sequenceNumber,
        snapshot: result.snapshot,
      },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    if (error instanceof ScoringConflictError) {
      return NextResponse.json(
        {
          error: error.message,
          authoritativeSequenceNumber: error.authoritativeSequenceNumber,
          snapshot: error.snapshot,
        },
        { status: 409 },
      );
    }
    return handleApiError(error);
  }
}
