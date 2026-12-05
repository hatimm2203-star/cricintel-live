import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { notificationPreferences, notifications } from "@/lib/db/schema";
import { handleApiError } from "@/lib/http";
import { requireAuthSession } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  markReadId: z.string().uuid().optional(),
  preferences: z
    .object({
      matchStart: z.boolean().optional(),
      wicketAlerts: z.boolean().optional(),
      milestones: z.boolean().optional(),
      officialUpdates: z.boolean().optional(),
    })
    .optional(),
});

export async function GET(request: Request) {
  try {
    const actor = await requireAuthSession(request.headers);
    const db = getDb();

    const [items, prefsRows] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, actor.user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(30),
      db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, actor.user.id))
        .limit(1),
    ]);

    return NextResponse.json({
      notifications: items,
      preferences: prefsRows[0] ?? {
        userId: actor.user.id,
        matchStart: true,
        wicketAlerts: true,
        milestones: true,
        officialUpdates: true,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAuthSession(request.headers);
    const body = updateSchema.parse(await request.json());
    const db = getDb();

    if (body.markReadId) {
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(notifications.id, body.markReadId),
            eq(notifications.userId, actor.user.id),
          ),
        );
    }

    if (body.preferences) {
      await db
        .insert(notificationPreferences)
        .values({
          userId: actor.user.id,
          matchStart: body.preferences.matchStart ?? true,
          wicketAlerts: body.preferences.wicketAlerts ?? true,
          milestones: body.preferences.milestones ?? true,
          officialUpdates: body.preferences.officialUpdates ?? true,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: notificationPreferences.userId,
          set: {
            ...(body.preferences.matchStart !== undefined
              ? { matchStart: body.preferences.matchStart }
              : {}),
            ...(body.preferences.wicketAlerts !== undefined
              ? { wicketAlerts: body.preferences.wicketAlerts }
              : {}),
            ...(body.preferences.milestones !== undefined
              ? { milestones: body.preferences.milestones }
              : {}),
            ...(body.preferences.officialUpdates !== undefined
              ? { officialUpdates: body.preferences.officialUpdates }
              : {}),
            updatedAt: new Date(),
          },
        });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
