import { NextResponse } from "next/server";
import { and, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { auditLogs, matchPlayingXis, mediaAssets, players, teamSquadMembers } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireAnyScopedPermission } from "@/lib/rbac/server";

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
  photoUrl: z.string().url().max(1000).nullable().optional(),
  careerStatsJson: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).nullable().optional(),
  auctionSoldPrice: z.number().int().min(0).nullable().optional(),
  tournamentId: z.string().uuid().optional(),
  teamId: z.string().uuid().optional(),
  squadRole: z.enum(["captain", "vice_captain", "wicketkeeper", "player"]).default("player"),
});

const updatePlayerSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string().min(2).max(100).optional(),
  displayName: z.string().min(2).max(40).optional(),
  playingRole: z
    .enum(["batter", "bowler", "all_rounder", "wicketkeeper_batter"])
    .optional(),
  photoUrl: z.string().url().max(1000).nullable().optional(),
  careerStatsJson: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).nullable().optional(),
  auctionSoldPrice: z.number().int().min(0).nullable().optional(),
  tournamentId: z.string().uuid().optional(),
  teamId: z.string().uuid().nullable().optional(),
  squadRole: z.enum(["captain", "vice_captain", "wicketkeeper", "player"]).optional(),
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
        careerStatsJson: players.careerStatsJson,
        auctionSoldPrice: players.auctionSoldPrice,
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
      let photoAssetId: string | null = null;
      if (body.photoUrl) {
        const [asset] = await tx
          .insert(mediaAssets)
          .values({
            blobUrl: body.photoUrl,
            pathname: `external/${Date.now()}-${body.displayName.trim()}`,
            contentType: "image/jpeg",
            byteSize: 0,
            entityType: "player_photo",
            uploadedBy: actor.user.id,
          })
          .returning();
        photoAssetId = asset.id;
      }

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
          careerStatsJson: body.careerStatsJson ?? null,
          auctionSoldPrice: body.auctionSoldPrice ?? null,
          photoAssetId,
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

      return { ...player, photoUrl: body.photoUrl ?? null };
    });

    return NextResponse.json({ player: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = updatePlayerSchema.parse(await request.json());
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
    const updated = await db.transaction(async (tx) => {
      let nextPhotoAssetId: string | null | undefined = undefined;
      if (body.photoUrl !== undefined) {
        if (body.photoUrl) {
          const [asset] = await tx
            .insert(mediaAssets)
            .values({
              blobUrl: body.photoUrl,
              pathname: `external/${Date.now()}-${body.id}`,
              contentType: "image/jpeg",
              byteSize: 0,
              entityType: "player_photo",
              entityId: body.id,
              uploadedBy: actor.user.id,
            })
            .returning();
          nextPhotoAssetId = asset.id;
        } else {
          nextPhotoAssetId = null;
        }
      }

      const [player] = await tx
        .update(players)
        .set({
          ...(body.fullName ? { fullName: body.fullName.trim() } : {}),
          ...(body.displayName ? { displayName: body.displayName.trim() } : {}),
          ...(body.playingRole ? { playingRole: body.playingRole } : {}),
          ...(body.careerStatsJson !== undefined
            ? { careerStatsJson: body.careerStatsJson }
            : {}),
          ...(body.auctionSoldPrice !== undefined
            ? { auctionSoldPrice: body.auctionSoldPrice }
            : {}),
          ...(nextPhotoAssetId !== undefined ? { photoAssetId: nextPhotoAssetId } : {}),
          updatedAt: new Date(),
        })
        .where(eq(players.id, body.id))
        .returning();

      if (!player) {
        throw new AuthGuardError(404, "Player not found");
      }

      if (body.tournamentId && body.teamId !== undefined) {
        await tx
          .delete(teamSquadMembers)
          .where(
            and(
              eq(teamSquadMembers.tournamentId, body.tournamentId),
              eq(teamSquadMembers.playerId, body.id),
            ),
          );

        if (body.teamId) {
          await tx.insert(teamSquadMembers).values({
            tournamentId: body.tournamentId,
            teamId: body.teamId,
            playerId: body.id,
            squadRole: body.squadRole ?? "player",
            isActive: true,
          });
        }
      }

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "player.updated",
        resourceType: "player",
        resourceId: player.id,
        metadataJson: {
          fullName: player.fullName,
          teamId: body.teamId ?? null,
        },
        ipAddress: getClientIp(request),
      });

      return player;
    });

    return NextResponse.json({ player: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const id = z.string().uuid().parse(url.searchParams.get("id"));

    const actor = await requireAnyScopedPermission(
      ["squad.manage", "team.manage", "tournament.manage"],
      { scopeType: "global" },
      request.headers,
    );

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.delete(teamSquadMembers).where(eq(teamSquadMembers.playerId, id));
      await tx.delete(matchPlayingXis).where(eq(matchPlayingXis.playerId, id));
      const deleted = await tx.delete(players).where(eq(players.id, id)).returning();
      if (deleted.length === 0) {
        throw new AuthGuardError(404, "Player not found");
      }
      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "player.deleted",
        resourceType: "player",
        resourceId: id,
        metadataJson: { fullName: deleted[0]!.fullName },
        ipAddress: getClientIp(request),
      });
    });

    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const pgCode =
      error && typeof error === "object"
        ? ((error as { code?: string }).code ??
          (error as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (pgCode === "23503") {
      return NextResponse.json(
        {
          error:
            "This player already has scored match deliveries. Keep them or delete the unscored/test match first.",
        },
        { status: 409 },
      );
    }
    return handleApiError(error);
  }
}
