import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  matchOfficials,
  userRoleAssignments,
  users,
} from "@/lib/db/schema";
import type { AppRole } from "@/lib/rbac/permissions";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const OFFICIAL_TO_RBAC_ROLE = {
  umpire_1: "umpire",
  umpire_2: "umpire",
  tv_umpire: "umpire",
  match_referee: "match_referee",
  primary_scorer: "scorer",
  backup_scorer: "scorer",
} as const satisfies Record<string, AppRole>;

const assignOfficialSchema = z.object({
  userId: z.string().min(1),
  officialRole: z.enum([
    "umpire_1",
    "umpire_2",
    "tv_umpire",
    "match_referee",
    "primary_scorer",
    "backup_scorer",
  ]),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const validMatchId = z.string().uuid().parse(matchId);
    const db = getDb();

    const rows = await db
      .select({
        id: matchOfficials.id,
        userId: matchOfficials.userId,
        userName: users.name,
        officialRole: matchOfficials.officialRole,
        isActive: matchOfficials.isActive,
        assignedAt: matchOfficials.assignedAt,
      })
      .from(matchOfficials)
      .innerJoin(users, eq(matchOfficials.userId, users.id))
      .where(eq(matchOfficials.matchId, validMatchId));

    return NextResponse.json({ officials: rows });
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

    const actor = await requireScopedPermission(
      "officials.assign",
      { scopeType: "match", scopeId: validMatchId },
      request.headers,
    );

    const body = assignOfficialSchema.parse(await request.json());
    const db = getDb();

    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, body.userId))
      .limit(1);

    if (!targetUser) {
      throw new AuthGuardError(404, "Official user account not found");
    }

    const rbacRole = OFFICIAL_TO_RBAC_ROLE[body.officialRole];

    const [official] = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(matchOfficials)
        .values({
          matchId: validMatchId,
          userId: body.userId,
          officialRole: body.officialRole,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: [
            matchOfficials.matchId,
            matchOfficials.userId,
            matchOfficials.officialRole,
          ],
          set: { isActive: true },
        })
        .returning();

      await tx
        .insert(userRoleAssignments)
        .values({
          userId: body.userId,
          role: rbacRole,
          scopeType: "match",
          scopeId: validMatchId,
          assignedBy: actor.user.id,
        })
        .onConflictDoNothing();

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "match.official_assigned",
        resourceType: "match",
        resourceId: validMatchId,
        metadataJson: {
          officialUserId: body.userId,
          officialRole: body.officialRole,
          rbacRole,
        },
        ipAddress: getClientIp(request),
      });

      return [inserted];
    });

    return NextResponse.json({ official }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
