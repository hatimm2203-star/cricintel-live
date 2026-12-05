import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { auditLogs, mediaAssets, standings, teams, tournamentGroups } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireAnyScopedPermission } from "@/lib/rbac/server";
import { recomputeTournamentStandingsInTx } from "@/lib/scoring/service";

export const dynamic = "force-dynamic";

async function fetchStandings(tournamentId: string) {
  const db = getDb();
  return db
    .select({
      id: standings.id,
      teamId: standings.teamId,
      teamName: teams.name,
      shortCode: teams.shortCode,
      primaryColor: teams.primaryColor,
      logoUrl: mediaAssets.blobUrl,
      groupId: standings.groupId,
      groupName: tournamentGroups.name,
      played: standings.played,
      won: standings.won,
      lost: standings.lost,
      tied: standings.tied,
      noResult: standings.noResult,
      points: standings.points,
      runsFor: standings.runsFor,
      ballsFacedFor: standings.ballsFacedFor,
      runsAgainst: standings.runsAgainst,
      ballsBowledAgainst: standings.ballsBowledAgainst,
      netRunRate: standings.netRunRate,
      updatedAt: standings.updatedAt,
    })
    .from(standings)
    .innerJoin(teams, eq(standings.teamId, teams.id))
    .leftJoin(mediaAssets, eq(teams.logoAssetId, mediaAssets.id))
    .leftJoin(tournamentGroups, eq(standings.groupId, tournamentGroups.id))
    .where(eq(standings.tournamentId, tournamentId))
    .orderBy(desc(standings.points), desc(standings.won), desc(standings.netRunRate));
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await context.params;
    const validTid = z.string().uuid().safeParse(tournamentId);
    if (!validTid.success) {
      throw new AuthGuardError(400, "Invalid tournamentId");
    }

    const rows = await fetchStandings(validTid.data);
    return NextResponse.json({ standings: rows });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await context.params;
    const validTid = z.string().uuid().safeParse(tournamentId);
    if (!validTid.success) {
      throw new AuthGuardError(400, "Invalid tournamentId");
    }

    const actor = await requireAnyScopedPermission(
      ["standings.recompute", "tournament.manage"],
      { scopeType: "tournament", scopeId: validTid.data },
      request.headers,
    );

    const db = getDb();
    await db.transaction(async (tx) => {
      await recomputeTournamentStandingsInTx(tx, validTid.data);
      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "standings.recomputed",
        resourceType: "tournament",
        resourceId: validTid.data,
        metadataJson: {},
        ipAddress: getClientIp(request),
      });
    });

    const rows = await fetchStandings(validTid.data);
    return NextResponse.json({ ok: true, standings: rows });
  } catch (error) {
    return handleApiError(error);
  }
}
