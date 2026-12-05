import { NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  matchPlayingXis,
  matches,
  players,
  teamSquadMembers,
} from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import {
  AuthGuardError,
  isGlobalSuperAdmin,
  requireScopedPermission,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const submitXiSchema = z.object({
  teamId: z.string().uuid(),
  players: z
    .array(
      z.object({
        playerId: z.string().uuid(),
        battingOrderHint: z.number().int().min(1).max(15),
        isCaptain: z.boolean().default(false),
        isWicketkeeper: z.boolean().default(false),
        isSubstitute: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(15),
});

const lockXiSchema = z.object({
  locked: z.boolean(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const validMatchId = z.string().uuid().parse(matchId);
    const db = getDb();

    const [match] = await db
      .select({
        id: matches.id,
        tournamentId: matches.tournamentId,
        homeTeamId: matches.homeTeamId,
        awayTeamId: matches.awayTeamId,
        playingXiLocked: matches.playingXiLocked,
      })
      .from(matches)
      .where(eq(matches.id, validMatchId))
      .limit(1);

    if (!match) {
      throw new AuthGuardError(404, "Match not found");
    }

    const xiRows = await db
      .select({
        id: matchPlayingXis.id,
        teamId: matchPlayingXis.teamId,
        playerId: matchPlayingXis.playerId,
        fullName: players.fullName,
        displayName: players.displayName,
        playingRole: players.playingRole,
        battingOrderHint: matchPlayingXis.battingOrderHint,
        isCaptain: matchPlayingXis.isCaptain,
        isWicketkeeper: matchPlayingXis.isWicketkeeper,
        isSubstitute: matchPlayingXis.isSubstitute,
      })
      .from(matchPlayingXis)
      .innerJoin(players, eq(matchPlayingXis.playerId, players.id))
      .where(eq(matchPlayingXis.matchId, validMatchId))
      .orderBy(asc(matchPlayingXis.battingOrderHint));

    return NextResponse.json({
      match,
      playingXi: xiRows,
    });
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
    const validMatchId = z.string().uuid().parse(matchId);
    const body = submitXiSchema.parse(await request.json());

    const actor = await requireScopedPermission(
      "match.submit_xi",
      { scopeType: "match", scopeId: validMatchId, teamId: body.teamId },
      request.headers,
    );

    const db = getDb();
    const [match] = await db
      .select({
        id: matches.id,
        tournamentId: matches.tournamentId,
        homeTeamId: matches.homeTeamId,
        awayTeamId: matches.awayTeamId,
        playingXiLocked: matches.playingXiLocked,
      })
      .from(matches)
      .where(eq(matches.id, validMatchId))
      .limit(1);

    if (!match) {
      throw new AuthGuardError(404, "Match not found");
    }

    if (body.teamId !== match.homeTeamId && body.teamId !== match.awayTeamId) {
      throw new AuthGuardError(400, "Team is not participating in this match");
    }

    if (match.playingXiLocked && !isGlobalSuperAdmin(actor.assignments)) {
      throw new AuthGuardError(403, "Playing XI is locked by match officials");
    }

    const playerIds = body.players.map((p) => p.playerId);
    if (new Set(playerIds).size !== playerIds.length) {
      throw new AuthGuardError(400, "Duplicate player entries in Playing XI");
    }

    // Verify all selected players belong to this team's active tournament squad
    const registeredSquad = await db
      .select({ playerId: teamSquadMembers.playerId })
      .from(teamSquadMembers)
      .where(
        and(
          eq(teamSquadMembers.tournamentId, match.tournamentId),
          eq(teamSquadMembers.teamId, body.teamId),
          eq(teamSquadMembers.isActive, true),
          inArray(teamSquadMembers.playerId, playerIds),
        ),
      );

    if (registeredSquad.length !== playerIds.length) {
      throw new AuthGuardError(
        400,
        "Every Playing XI player must be registered in the team's tournament squad",
      );
    }

    const saved = await db.transaction(async (tx) => {
      await tx
        .delete(matchPlayingXis)
        .where(
          and(
            eq(matchPlayingXis.matchId, validMatchId),
            eq(matchPlayingXis.teamId, body.teamId),
          ),
        );

      const inserted = await tx
        .insert(matchPlayingXis)
        .values(
          body.players.map((p) => ({
            matchId: validMatchId,
            teamId: body.teamId,
            playerId: p.playerId,
            battingOrderHint: p.battingOrderHint,
            isCaptain: p.isCaptain,
            isWicketkeeper: p.isWicketkeeper,
            isSubstitute: p.isSubstitute,
            submittedBy: actor.user.id,
          })),
        )
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "match.playing_xi_submitted",
        resourceType: "match",
        resourceId: validMatchId,
        metadataJson: { teamId: body.teamId, count: inserted.length },
        ipAddress: getClientIp(request),
      });

      return inserted;
    });

    return NextResponse.json({ playingXi: saved }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const validMatchId = z.string().uuid().parse(matchId);
    const body = lockXiSchema.parse(await request.json());

    const actor = await requireScopedPermission(
      "match.verify_xi",
      { scopeType: "match", scopeId: validMatchId },
      request.headers,
    );

    const db = getDb();
    const [updated] = await db
      .update(matches)
      .set({ playingXiLocked: body.locked, updatedAt: new Date() })
      .where(eq(matches.id, validMatchId))
      .returning();

    if (!updated) {
      throw new AuthGuardError(404, "Match not found");
    }

    await db.insert(auditLogs).values({
      actorUserId: actor.user.id,
      action: body.locked ? "match.playing_xi_locked" : "match.playing_xi_unlocked",
      resourceType: "match",
      resourceId: validMatchId,
      metadataJson: { playingXiLocked: updated.playingXiLocked },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ match: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
