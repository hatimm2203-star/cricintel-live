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
  logoUrl: z.string().url().max(1000).nullable().optional(),
  tournamentId: z.string().uuid().optional(),
  groupId: z.string().uuid().optional(),
});

const updateTeamSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(2).max(80).optional(),
  shortCode: z
    .string()
    .min(2)
    .max(5)
    .regex(/^[A-Za-z0-9]+$/, "Short code must be alphanumeric")
    .optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  logoUrl: z.string().url().max(1000).nullable().optional(),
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
      let logoAssetId: string | null = null;
      if (body.logoUrl) {
        const [asset] = await tx
          .insert(mediaAssets)
          .values({
            blobUrl: body.logoUrl,
            pathname: `external/team-${Date.now()}-${body.shortCode.trim().toUpperCase()}`,
            contentType: "image/jpeg",
            byteSize: 0,
            entityType: "team_logo",
            uploadedBy: actor.user.id,
          })
          .returning();
        logoAssetId = asset.id;
      }

      const [team] = await tx
        .insert(teams)
        .values({
          name: body.name.trim(),
          shortCode: body.shortCode.trim().toUpperCase(),
          primaryColor: body.primaryColor,
          secondaryColor: body.secondaryColor,
          logoAssetId,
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

      return { ...team, logoUrl: body.logoUrl ?? null };
    });

    return NextResponse.json({ team: created }, { status: 201 });
  } catch (error) {
    const pgCode =
      error && typeof error === "object"
        ? ((error as { code?: string }).code ??
          (error as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "Team short code already exists" },
        { status: 409 },
      );
    }
    if (pgCode === "23503") {
      return handleApiError(new AuthGuardError(404, "Referenced tournament or group not found"));
    }
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = updateTeamSchema.parse(await request.json());
    const actor = await requireScopedPermission(
      "team.manage",
      { scopeType: "team", scopeId: body.id },
      request.headers,
    );

    const db = getDb();
    const updated = await db.transaction(async (tx) => {
      let nextLogoAssetId: string | null | undefined = undefined;
      if (body.logoUrl !== undefined) {
        if (body.logoUrl) {
          const [asset] = await tx
            .insert(mediaAssets)
            .values({
              blobUrl: body.logoUrl,
              pathname: `external/team-${Date.now()}-${body.id}`,
              contentType: "image/jpeg",
              byteSize: 0,
              entityType: "team_logo",
              entityId: body.id,
              uploadedBy: actor.user.id,
            })
            .returning();
          nextLogoAssetId = asset.id;
        } else {
          nextLogoAssetId = null;
        }
      }

      const [team] = await tx
        .update(teams)
        .set({
          ...(body.name ? { name: body.name.trim() } : {}),
          ...(body.shortCode ? { shortCode: body.shortCode.trim().toUpperCase() } : {}),
          ...(body.primaryColor ? { primaryColor: body.primaryColor } : {}),
          ...(nextLogoAssetId !== undefined ? { logoAssetId: nextLogoAssetId } : {}),
          updatedAt: new Date(),
        })
        .where(eq(teams.id, body.id))
        .returning();

      if (!team) {
        throw new AuthGuardError(404, "Team not found");
      }

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "team.updated",
        resourceType: "team",
        resourceId: team.id,
        metadataJson: { name: team.name, shortCode: team.shortCode },
        ipAddress: getClientIp(request),
      });

      return team;
    });

    return NextResponse.json({ team: updated });
  } catch (error) {
    const pgCode =
      error && typeof error === "object"
        ? ((error as { code?: string }).code ??
          (error as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json({ error: "Team short code already exists" }, { status: 409 });
    }
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const id = z.string().uuid().parse(url.searchParams.get("id"));

    const actor = await requireScopedPermission(
      "team.manage",
      { scopeType: "team", scopeId: id },
      request.headers,
    );

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.delete(standings).where(eq(standings.teamId, id));
      await tx.delete(tournamentTeams).where(eq(tournamentTeams.teamId, id));
      const deleted = await tx.delete(teams).where(eq(teams.id, id)).returning();
      if (deleted.length === 0) {
        throw new AuthGuardError(404, "Team not found");
      }
      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "team.deleted",
        resourceType: "team",
        resourceId: id,
        metadataJson: { name: deleted[0]!.name, shortCode: deleted[0]!.shortCode },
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
            "This team is scheduled in a match or has squad players referenced by matches. Delete those matches first.",
        },
        { status: 409 },
      );
    }
    return handleApiError(error);
  }
}
