import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  mediaAssets,
  tournamentGroups,
  tournamentRules,
  tournaments,
  userRoleAssignments,
} from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import {
  getServerSessionContext,
  requireScopedPermission,
} from "@/lib/rbac/server";
import { isAssignmentAuthorized } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const createTournamentSchema = z.object({
  name: z.string().min(3).max(120),
  slug: z
    .string()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens"),
  season: z.string().min(2).max(20),
  format: z.enum(["T20", "ODI", "T10", "Custom"]).default("T20"),
  status: z.enum(["draft", "registration", "active"]).default("registration"),
  description: z.string().max(1000).optional(),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
  oversPerInnings: z.number().int().min(1).max(50).default(20),
  maxOversPerBowler: z.number().int().min(1).max(15).default(4),
  ballsPerOver: z.number().int().min(4).max(8).default(6),
  wideRuns: z.number().int().min(0).max(5).default(1),
  noballRuns: z.number().int().min(0).max(5).default(1),
  freeHitOnNoball: z.boolean().default(true),
  superOverEnabled: z.boolean().default(true),
  winPoints: z.number().int().min(1).max(10).default(2),
  tiePoints: z.number().int().min(0).max(5).default(1),
  nrPoints: z.number().int().min(0).max(5).default(1),
  groups: z.array(z.string().min(1).max(40)).max(8).optional(),
});

export async function GET(request: Request) {
  try {
    const db = getDb();
    const ctx = await getServerSessionContext(request.headers);

    const rows = await db
      .select({
        id: tournaments.id,
        slug: tournaments.slug,
        name: tournaments.name,
        season: tournaments.season,
        format: tournaments.format,
        status: tournaments.status,
        description: tournaments.description,
        startDate: tournaments.startDate,
        endDate: tournaments.endDate,
        bannerUrl: mediaAssets.blobUrl,
        oversPerInnings: tournamentRules.oversPerInnings,
        maxOversPerBowler: tournamentRules.maxOversPerBowler,
      })
      .from(tournaments)
      .leftJoin(mediaAssets, eq(tournaments.bannerAssetId, mediaAssets.id))
      .leftJoin(tournamentRules, eq(tournaments.id, tournamentRules.tournamentId))
      .orderBy(desc(tournaments.createdAt));

    const visible = rows.filter((row) => {
      if (row.status !== "draft" && row.status !== "archived") {
        return true;
      }
      if (!ctx) return false;
      return isAssignmentAuthorized(ctx.assignments, "tournament.manage", {
        scopeType: "tournament",
        scopeId: row.id,
      });
    });

    return NextResponse.json({ tournaments: visible });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireScopedPermission(
      "tournament.manage",
      { scopeType: "global" },
      request.headers,
    );
    const body = createTournamentSchema.parse(await request.json());

    const db = getDb();
    const created = await db.transaction(async (tx) => {
      const [tournament] = await tx
        .insert(tournaments)
        .values({
          name: body.name.trim(),
          slug: body.slug.trim().toLowerCase(),
          season: body.season.trim(),
          format: body.format,
          status: body.status,
          description: body.description?.trim() ?? null,
          startDate: body.startDate ?? null,
          endDate: body.endDate ?? null,
          createdBy: actor.user.id,
        })
        .returning();

      const [rules] = await tx
        .insert(tournamentRules)
        .values({
          tournamentId: tournament.id,
          oversPerInnings: body.oversPerInnings,
          maxOversPerBowler: body.maxOversPerBowler,
          ballsPerOver: body.ballsPerOver,
          wideRuns: body.wideRuns,
          noballRuns: body.noballRuns,
          freeHitOnNoball: body.freeHitOnNoball,
          superOverEnabled: body.superOverEnabled,
          winPoints: body.winPoints,
          tiePoints: body.tiePoints,
          nrPoints: body.nrPoints,
        })
        .returning();

      const groupNames =
        body.groups && body.groups.length > 0 ? body.groups : ["League Table"];
      const createdGroups = await tx
        .insert(tournamentGroups)
        .values(
          groupNames.map((name, idx) => ({
            tournamentId: tournament.id,
            name: name.trim(),
            sortOrder: idx + 1,
          })),
        )
        .returning();

      await tx
        .insert(userRoleAssignments)
        .values({
          userId: actor.user.id,
          role: "tournament_admin",
          scopeType: "tournament",
          scopeId: tournament.id,
          assignedBy: actor.user.id,
        })
        .onConflictDoNothing();

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "tournament.created",
        resourceType: "tournament",
        resourceId: tournament.id,
        metadataJson: { slug: tournament.slug, format: tournament.format },
        ipAddress: getClientIp(request),
      });

      return { tournament, rules, groups: createdGroups };
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const pgCode =
      error && typeof error === "object"
        ? ((error as { code?: string }).code ??
          (error as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "A tournament with this slug already exists" },
        { status: 409 },
      );
    }
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const schema = z.object({
      tournamentId: z.string().uuid(),
      status: z.enum(["draft", "registration", "active", "completed", "archived"]).optional(),
      name: z.string().min(3).max(120).optional(),
      description: z.string().max(1000).nullable().optional(),
    });
    const body = schema.parse(await request.json());

    const actor = await requireScopedPermission(
      "tournament.manage",
      { scopeType: "tournament", scopeId: body.tournamentId },
      request.headers,
    );

    const db = getDb();
    const [updated] = await db
      .update(tournaments)
      .set({
        ...(body.status ? { status: body.status } : {}),
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        updatedAt: new Date(),
      })
      .where(inArray(tournaments.id, [body.tournamentId]))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Tournament not found" }, { status: 404 });
    }

    await db.insert(auditLogs).values({
      actorUserId: actor.user.id,
      action: "tournament.updated",
      resourceType: "tournament",
      resourceId: updated.id,
      metadataJson: { status: updated.status },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ tournament: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
