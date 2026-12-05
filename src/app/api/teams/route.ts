import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  mediaAssets,
  standings,
  teams,
  tournamentTeams,
  userRoleAssignments,
} from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const createTeamSchema = z.object({
  name: z.string().min(2).max(80),
  shortCode: z
    .string()
    .min(2)
    .max(5)
    .regex(/^[A-Za-z0-9]+$/, "Short code must be alphanumeric"),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#10b981"),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0f172a"),
  tournamentId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
});

export async function GET() {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: teams.id,
        name: teams.name,
        shortCode: teams.shortCode,
        primaryColor: teams.primaryColor,
        secondaryColor: teams.secondaryColor,
        logoUrl: mediaAssets.blobUrl,
        createdAt: teams.createdAt,
      })
      .from(teams)
      .leftJoin(mediaAssets, eq(teams.logoAssetId, mediaAssets.id));

    return NextResponse.json({ teams: rows });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = createTeamSchema.parse(await request.json());

    const actor = await requireScopedPermission(
      "team.manage",
      body.tournamentId
        ? { scopeType: "tournament", scopeId: body.tournamentId }
        : { scopeType: "global" },
      request.headers,
    );

    const db = getDb();
    const created = await db.transaction(async (tx) => {
      const [team] = await tx
        .insert(teams)
        .values({
          name: body.name.trim(),
          shortCode: body.shortCode.trim().toUpperCase(),
          primaryColor: body.primaryColor,
          secondaryColor: body.secondaryColor,
          createdBy: actor.user.id,
        })
        .returning();

      if (body.tournamentId) {
        await tx
          .insert(tournamentTeams)
          .values({
            tournamentId: body.tournamentId,
            teamId: team.id,
            groupId: body.groupId ?? null,
          })
          .onConflictDoNothing();

        await tx
          .insert(standings)
          .values({
            tournamentId: body.tournamentId,
            teamId: team.id,
            groupId: body.groupId ?? null,
          })
          .onConflictDoNothing();
      }

      await tx
        .insert(userRoleAssignments)
        .values({
          userId: actor.user.id,
          role: "team_manager",
          scopeType: "team",
          scopeId: team.id,
          assignedBy: actor.user.id,
        })
        .onConflictDoNothing();

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "team.created",
        resourceType: "team",
        resourceId: team.id,
        metadataJson: {
          shortCode: team.shortCode,
          tournamentId: body.tournamentId ?? null,
        },
        ipAddress: getClientIp(request),
      });

      return team;
    });

    return NextResponse.json({ team: created }, { status: 201 });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "23505"
    ) {
      return NextResponse.json(
        { error: "Team short code already exists" },
        { status: 409 },
      );
    }
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "23503"
    ) {
      return handleApiError(new AuthGuardError(404, "Referenced tournament or group not found"));
    }
    return handleApiError(error);
  }
}
