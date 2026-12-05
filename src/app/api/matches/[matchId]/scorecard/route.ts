import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { handleApiError } from "@/lib/http";
import { AuthGuardError } from "@/lib/rbac/server";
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
    const snapshot = await buildMatchScorecardSnapshot(db, validMatchId.data);
    return NextResponse.json({ snapshot });
  } catch (error) {
    return handleApiError(error);
  }
}
