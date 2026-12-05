import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_MEDIA_BYTES,
  uploadMediaAsset,
} from "@/lib/blob";
import { getDb } from "@/lib/db";
import { auditLogs, mediaAssets, players, teams, tournaments } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireAnyScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const entityTypeSchema = z.enum(["team_logo", "player_photo", "tournament_banner"]);
const scopeTypeSchema = z.enum(["global", "tournament", "team"]);

function sanitizeFilename(filename: string): string {
  return filename
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "asset";
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new AuthGuardError(400, "Image file is required");
    }

    const entityType = entityTypeSchema.parse(formData.get("entityType"));
    const entityId = z.string().uuid().parse(formData.get("entityId"));
    const scopeType = scopeTypeSchema.parse(formData.get("scopeType") ?? "global");
    const rawScopeId = formData.get("scopeId");
    const scopeId =
      typeof rawScopeId === "string" && rawScopeId.trim()
        ? z.string().uuid().parse(rawScopeId.trim())
        : null;

    if (scopeType !== "global" && !scopeId) {
      throw new AuthGuardError(400, `scopeId is required for ${scopeType} scope`);
    }

    const actor = await requireAnyScopedPermission(
      ["media.upload_team", "tournament.manage"],
      { scopeType, scopeId },
      request.headers,
    );

    if (!ALLOWED_IMAGE_TYPES.has(fileEntry.type)) {
      throw new AuthGuardError(
        400,
        `Unsupported image format (${fileEntry.type || "unknown"}). Use WebP, PNG, JPEG, or AVIF.`,
      );
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_MEDIA_BYTES) {
      throw new AuthGuardError(400, "Image size must be between 1 byte and 2 MB");
    }

    const safeName = sanitizeFilename(fileEntry.name);
    const pathname = `cricintel/${entityType}/${entityId}/${safeName}`;
    const blobResult = await uploadMediaAsset({
      pathname,
      body: fileEntry,
      contentType: fileEntry.type,
    });

    const db = getDb();
    const [asset] = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(mediaAssets)
        .values({
          blobUrl: blobResult.url,
          pathname: blobResult.pathname,
          contentType: fileEntry.type,
          byteSize: fileEntry.size,
          entityType,
          entityId,
          uploadedBy: actor.user.id,
        })
        .returning();

      if (entityType === "team_logo") {
        await tx
          .update(teams)
          .set({ logoAssetId: inserted.id, updatedAt: new Date() })
          .where(eq(teams.id, entityId));
      } else if (entityType === "player_photo") {
        await tx
          .update(players)
          .set({ photoAssetId: inserted.id, updatedAt: new Date() })
          .where(eq(players.id, entityId));
      } else if (entityType === "tournament_banner") {
        await tx
          .update(tournaments)
          .set({ bannerAssetId: inserted.id, updatedAt: new Date() })
          .where(eq(tournaments.id, entityId));
      }

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "media.uploaded",
        resourceType: entityType,
        resourceId: entityId,
        metadataJson: {
          mediaAssetId: inserted.id,
          byteSize: fileEntry.size,
          contentType: fileEntry.type,
        },
        ipAddress: getClientIp(request),
      });

      return [inserted];
    });

    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
