import { NextResponse } from "next/server";
import { eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { auditLogs, mediaAssets, players, teamSquadMembers } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { requireAnyScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const createPlayerSchema = z.object({
  fullName: z.string().min(2).max(100),
  displayName: z.string().min(2).max(40),
  battingStyle: z.enum(["right_hand", "left_hand"]).default("right_hand"),
  bowlingStyle: z
    .enum([
      "right_arm_fast",
      "right_arm_medium",
      "right_arm_offspin",
      "right_arm_legspin",
      "left_arm_fast",
      "left_arm_medium",
      "left_arm_orthodox",
      "left_arm_wrist_spin",
      "none",
    ])
    .default("none"),
  playingRole: z
    .enum(["batter", "bowler", "all_rounder", "wicketkeeper_batter"])
    .default("batter"),
  jerseyNumber: z.number().int().min(0).max(999).nullable().optional(),
  nationality: z.string().max(60).nullable().optional(),
  tournamentId: z.string().uuid().optional(),
  teamId: z.string().uuid().optional(),
  squadRole: z.enum(["captain", "vice_captain", "wicketkeeper", "player"]).default("player"),
});

export async function GET(request: Request) {
  try {
    const db = getDb();
    const url = new URL(request.url);
    const query = url.searchParams.get("q")?.trim();

    const baseQuery = db
      .select({
        id: players.id,
        fullName: players.fullName,
        displayName: players.displayName,
        battingStyle: players.battingStyle,
        bowlingStyle: players.bowlingStyle,
        playingRole: players.playingRole,
        jerseyNumber: players.jerseyNumber,
        nationality: players.nationality,
        photoUrl: mediaAssets.blobUrl,
      })
      .from(players)
      .leftJoin(mediaAssets, eq(players.photoAssetId, mediaAssets.id));

    const rows = query
      ? await baseQuery.where(
          or(
            ilike(players.fullName, `%${query}%`),
            ilike(players.displayName, `%${query}%`),
          ),
        )
      : await baseQuery;

    return NextResponse.json({ players: rows });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = createPlayerSchema.parse(await request.json());

    const scope = body.teamId
      ? { scopeType: "team" as const, scopeId: body.teamId }
      : body.tournamentId
        ? { scopeType: "tournament" as const, scopeId: body.tournamentId }
        : { scopeType: "global" as const };

    const actor = await requireAnyScopedPermission(
      ["squad.manage", "team.manage", "tournament.manage"],
      scope,
      request.headers,
    );

    const db = getDb();
    const created = await db.transaction(async (tx) => {
      const [player] = await tx
        .insert(players)
        .values({
          fullName: body.fullName.trim(),
          displayName: body.displayName.trim(),
          battingStyle: body.battingStyle,
          bowlingStyle: body.bowlingStyle,
          playingRole: body.playingRole,
          jerseyNumber: body.jerseyNumber ?? null,
          nationality: body.nationality?.trim() ?? null,
        })
        .returning();

      if (body.tournamentId && body.teamId) {
        await tx
          .insert(teamSquadMembers)
          .values({
            tournamentId: body.tournamentId,
            teamId: body.teamId,
            playerId: player.id,
            squadRole: body.squadRole,
          })
          .onConflictDoUpdate({
            target: [
              teamSquadMembers.tournamentId,
              teamSquadMembers.teamId,
              teamSquadMembers.playerId,
            ],
            set: { squadRole: body.squadRole, isActive: true },
          });
      }

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "player.created",
        resourceType: "player",
        resourceId: player.id,
        metadataJson: {
          fullName: player.fullName,
          tournamentId: body.tournamentId ?? null,
          teamId: body.teamId ?? null,
        },
        ipAddress: getClientIp(request),
      });

      return player;
    });

    return NextResponse.json({ player: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
