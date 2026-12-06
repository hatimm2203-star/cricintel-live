import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { handleApiError } from "@/lib/http";
import { AuthGuardError } from "@/lib/rbac/server";
import { buildMatchScorecardSnapshot } from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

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

    const url = new URL(request.url);
    const sinceSeq = Number(url.searchParams.get("sinceSeq") ?? "-1");
    const sinceRunsParam = url.searchParams.get("sinceRuns");
    const sinceStatus = url.searchParams.get("sinceStatus");

    const db = getDb();
    const snapshot = await buildMatchScorecardSnapshot(db, validMatchId.data);
    const activeInn =
      snapshot.innings.find(
        (i) => i.inningsNumber === snapshot.match.currentInningsNumber,
      ) ?? snapshot.innings[snapshot.innings.length - 1];

    const currentSeq = activeInn?.lastSequenceNumber ?? 0;
    const currentRuns = activeInn?.totalRuns ?? 0;
    const hasChanges =
      (Number.isFinite(sinceSeq) ? currentSeq !== sinceSeq : true) ||
      (sinceRunsParam !== null && Number(sinceRunsParam) !== currentRuns) ||
      (sinceStatus !== null && sinceStatus !== snapshot.match.status);

    return NextResponse.json(
      {
        snapshot,
        currentSequenceNumber: currentSeq,
        hasChanges,
        polledAt: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=3, stale-while-revalidate=5",
        },
      },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
