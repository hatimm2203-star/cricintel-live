import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  mediaAssets,
  players,
  standings,
  teamSquadMembers,
  teams,
  tournamentTeams,
} from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { isAssignmentAuthorized } from "@/lib/rbac/guard";
import {
  AuthGuardError,
  requireAuthSession,
  requireScopedPermission,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const enrollTeamSchema = z.object({
  teamId: z.string().uuid(),
  groupId: z.string().uuid().nullable().optional(),
});

const squadMemberSchema = z.object({
  teamId: z.string().uuid(),
  playerId: z.string().uuid(),
  squadRole: z.enum(["captain", "vice_captain", "wicketkeeper", "player"]).default("player"),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await context.params;
    const validTid = z.string().uuid().parse(tournamentId);
    const db = getDb();

    const enrolled = await db
      .select({
        enrollmentId: tournamentTeams.id,
        teamId: teams.id,
        teamName: teams.name,
        shortCode: teams.shortCode,
        primaryColor: teams.primaryColor,
        logoUrl: mediaAssets.blobUrl,
        groupId: tournamentTeams.groupId,
      })
      .from(tournamentTeams)
      .innerJoin(teams, eq(tournamentTeams.teamId, teams.id))
      .leftJoin(mediaAssets, eq(teams.logoAssetId, mediaAssets.id))
      .where(eq(tournamentTeams.tournamentId, validTid));

    const squadRows = await db
      .select({
        id: teamSquadMembers.id,
        teamId: teamSquadMembers.teamId,
        playerId: players.id,
        fullName: players.fullName,
        displayName: players.displayName,
        playingRole: players.playingRole,
        squadRole: teamSquadMembers.squadRole,
        jerseyNumber: players.jerseyNumber,
        isActive: teamSquadMembers.isActive,
        photoUrl: mediaAssets.blobUrl,
      })
      .from(teamSquadMembers)
      .innerJoin(players, eq(teamSquadMembers.playerId, players.id))
      .leftJoin(mediaAssets, eq(players.photoAssetId, mediaAssets.id))
      .where(
        and(
          eq(teamSquadMembers.tournamentId, validTid),
          eq(teamSquadMembers.isActive, true),
        ),
      );

    return NextResponse.json({ teams: enrolled, squads: squadRows });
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
    const validTid = z.string().uuid().parse(tournamentId);
    const body = await request.json();

    // Distinguish enrolling a team vs registering a player in a team's squad
    if (body && typeof body === "object" && "playerId" in body) {
      const parsed = squadMemberSchema.parse(body);
      const actor = await requireAuthSession(request.headers);
      const canManageTeamDirect = isAssignmentAuthorized(
        actor.assignments,
        "squad.manage",
        { scopeType: "team", scopeId: parsed.teamId },
      );
      const canManageThisTournament = isAssignmentAuthorized(
        actor.assignments,
        "tournament.manage",
        { scopeType: "tournament", scopeId: validTid },
      );
      if (!canManageTeamDirect && !canManageThisTournament) {
        throw new AuthGuardError(
          403,
          "Forbidden: cannot manage squad for this team in this tournament",
        );
      }

      const db = getDb();
      const [enrollment] = await db
        .select({ id: tournamentTeams.id })
        .from(tournamentTeams)
        .where(
          and(
            eq(tournamentTeams.tournamentId, validTid),
            eq(tournamentTeams.teamId, parsed.teamId),
          ),
        )
        .limit(1);

      if (!enrollment) {
        throw new AuthGuardError(400, "Team must be enrolled in tournament before adding squad members");
      }

      const [member] = await db
        .insert(teamSquadMembers)
        .values({
          tournamentId: validTid,
          teamId: parsed.teamId,
          playerId: parsed.playerId,
          squadRole: parsed.squadRole,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: [
            teamSquadMembers.tournamentId,
            teamSquadMembers.teamId,
            teamSquadMembers.playerId,
          ],
          set: { squadRole: parsed.squadRole, isActive: true },
        })
        .returning();

      await db.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "squad.member_registered",
        resourceType: "team_squad_member",
        resourceId: member.id,
        metadataJson: { tournamentId: validTid, teamId: parsed.teamId, playerId: parsed.playerId },
        ipAddress: getClientIp(request),
      });

      return NextResponse.json({ member }, { status: 201 });
    }

    const parsedTeam = enrollTeamSchema.parse(body);
    const actor = await requireScopedPermission(
      "tournament.manage",
      { scopeType: "tournament", scopeId: validTid },
      request.headers,
    );

    const db = getDb();
    const [enrolled] = await db.transaction(async (tx) => {
      const [tt] = await tx
        .insert(tournamentTeams)
        .values({
          tournamentId: validTid,
          teamId: parsedTeam.teamId,
          groupId: parsedTeam.groupId ?? null,
        })
        .onConflictDoNothing()
        .returning();

      await tx
        .insert(standings)
        .values({
          tournamentId: validTid,
          teamId: parsedTeam.teamId,
          groupId: parsedTeam.groupId ?? null,
        })
        .onConflictDoNothing();

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "tournament.team_enrolled",
        resourceType: "tournament_team",
        resourceId: `${validTid}:${parsedTeam.teamId}`,
        metadataJson: { tournamentId: validTid, teamId: parsedTeam.teamId },
        ipAddress: getClientIp(request),
      });

      return [tt];
    });

    return NextResponse.json({ enrolled }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
