import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp, handleApiError } from "@/lib/http";
import { publishMatchEvent } from "@/lib/realtime/ably";
import {
  AuthGuardError,
  requireAnyScopedPermission,
  requireScopedPermission,
} from "@/lib/rbac/server";
import {
  recordTossTransaction,
  setCreasePlayersTransaction,
  startInningsTransaction,
  updateMatchStatusTransaction,
} from "@/lib/scoring/match-state";

export const dynamic = "force-dynamic";

const stateActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("record_toss"),
    tossWinnerTeamId: z.string().uuid(),
    tossDecision: z.enum(["bat", "bowl"]),
  }),
  z.object({
    action: z.literal("start_innings"),
    inningsNumber: z.number().int().min(1).max(4),
    battingTeamId: z.string().uuid(),
    bowlingTeamId: z.string().uuid(),
    strikerId: z.string().uuid(),
    nonStrikerId: z.string().uuid(),
    bowlerId: z.string().uuid(),
    maxOvers: z.number().int().min(1).max(50).optional(),
    isSuperOver: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("set_crease"),
    inningsId: z.string().uuid(),
    strikerId: z.string().uuid().nullable().optional(),
    nonStrikerId: z.string().uuid().nullable().optional(),
    bowlerId: z.string().uuid().nullable().optional(),
    swapStrike: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("set_status"),
    status: z.enum(["innings_break", "rain_delay", "live", "abandoned", "completed"]),
    winnerTeamId: z.string().uuid().nullable().optional(),
    resultSummary: z.string().max(200).nullable().optional(),
  }),
]);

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

    const body = stateActionSchema.parse(await request.json());
    const ipAddress = getClientIp(request);

    if (body.action === "record_toss") {
      const actor = await requireAnyScopedPermission(
        ["match.toss", "scoring.record"],
        { scopeType: "match", scopeId: validMatchId.data },
        request.headers,
      );
      const snapshot = await recordTossTransaction({
        matchId: validMatchId.data,
        actorUserId: actor.user.id,
        tossWinnerTeamId: body.tossWinnerTeamId,
        tossDecision: body.tossDecision,
        ipAddress,
      });
      await publishMatchEvent("match_state_changed", snapshot);
      return NextResponse.json({ snapshot });
    }

    if (body.action === "start_innings") {
      const actor = await requireAnyScopedPermission(
        ["innings.transition", "scoring.record"],
        { scopeType: "match", scopeId: validMatchId.data },
        request.headers,
      );
      const snapshot = await startInningsTransaction({
        matchId: validMatchId.data,
        actorUserId: actor.user.id,
        inningsNumber: body.inningsNumber,
        battingTeamId: body.battingTeamId,
        bowlingTeamId: body.bowlingTeamId,
        strikerId: body.strikerId,
        nonStrikerId: body.nonStrikerId,
        bowlerId: body.bowlerId,
        maxOvers: body.maxOvers,
        isSuperOver: body.isSuperOver,
        ipAddress,
      });
      await publishMatchEvent("match_state_changed", snapshot);
      return NextResponse.json({ snapshot }, { status: 201 });
    }

    if (body.action === "set_crease") {
      const actor = await requireScopedPermission(
        "scoring.record",
        { scopeType: "match", scopeId: validMatchId.data },
        request.headers,
      );
      const snapshot = await setCreasePlayersTransaction({
        matchId: validMatchId.data,
        inningsId: body.inningsId,
        actorUserId: actor.user.id,
        strikerId: body.strikerId,
        nonStrikerId: body.nonStrikerId,
        bowlerId: body.bowlerId,
        swapStrike: body.swapStrike,
      });
      await publishMatchEvent("match_state_changed", snapshot);
      return NextResponse.json({ snapshot });
    }

    const actor = await requireAnyScopedPermission(
      ["match.finalize", "match.status_update", "innings.transition"],
      { scopeType: "match", scopeId: validMatchId.data },
      request.headers,
    );
    const snapshot = await updateMatchStatusTransaction({
      matchId: validMatchId.data,
      actorUserId: actor.user.id,
      status: body.status,
      winnerTeamId: body.winnerTeamId,
      resultSummary: body.resultSummary,
      ipAddress,
    });
    await publishMatchEvent("match_state_changed", snapshot);
    return NextResponse.json({ snapshot });
  } catch (error) {
    return handleApiError(error);
  }
}
