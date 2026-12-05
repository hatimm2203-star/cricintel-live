import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { auditLogs, userRoleAssignments, users } from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import {
  AuthGuardError,
  isSuperAdminEmail,
  requireScopedPermission,
} from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const toggleUserSchema = z.object({
  userId: z.string().min(1),
  isActive: z.boolean(),
});

export async function GET(request: Request) {
  try {
    await requireScopedPermission(
      "role.assign",
      { scopeType: "global" },
      request.headers,
    );

    const db = getDb();
    const [userRows, assignmentRows] = await Promise.all([
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(200),
      db
        .select({
          userId: userRoleAssignments.userId,
          role: userRoleAssignments.role,
          scopeType: userRoleAssignments.scopeType,
        })
        .from(userRoleAssignments),
    ]);

    const rolesByUser = new Map<string, string[]>();
    for (const row of assignmentRows) {
      const list = rolesByUser.get(row.userId) ?? [];
      list.push(`${row.role} (${row.scopeType})`);
      rolesByUser.set(row.userId, list);
    }

    const sanitizedUsers = userRows.map((u) => {
      const rootSuper = isSuperAdminEmail(u.email);
      const roles = rolesByUser.get(u.id) ?? [];
      if (rootSuper && !roles.some((r) => r.startsWith("super_admin (global)"))) {
        roles.unshift("super_admin (global)");
      }
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        isActive: rootSuper ? true : u.isActive,
        isRootSuperAdmin: rootSuper,
        createdAt: u.createdAt.toISOString(),
        roles,
      };
    });

    return NextResponse.json({ users: sanitizedUsers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireScopedPermission(
      "role.assign",
      { scopeType: "global" },
      request.headers,
    );
    const body = toggleUserSchema.parse(await request.json());

    const db = getDb();
    const [target] = await db
      .select({
        id: users.id,
        email: users.email,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, body.userId))
      .limit(1);

    if (!target) {
      throw new AuthGuardError(404, "User not found");
    }

    if (isSuperAdminEmail(target.email) && !body.isActive) {
      throw new AuthGuardError(
        403,
        "Forbidden: protected root super_admin account cannot be deactivated",
      );
    }

    const [updated] = await db
      .update(users)
      .set({ isActive: body.isActive, updatedAt: new Date() })
      .where(eq(users.id, body.userId))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        isActive: users.isActive,
      });

    await db.insert(auditLogs).values({
      actorUserId: actor.user.id,
      action: body.isActive ? "admin.user_activated" : "admin.user_deactivated",
      resourceType: "user",
      resourceId: updated.id,
      metadataJson: { isActive: updated.isActive },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true, user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
