import { NextResponse } from "next/server";
import { z } from "zod";
import { APP_ROLES } from "@/lib/rbac/permissions";
import {
  assignScopedRole,
  listScopedRoleAssignments,
  requireAuthSession,
  revokeScopedRole,
} from "@/lib/rbac/server";
import { getClientIp, handleApiError } from "@/lib/http";

export const dynamic = "force-dynamic";

const scopeTypeSchema = z.enum(["global", "tournament", "team", "match"]);

const assignRoleSchema = z.object({
  targetUserId: z.string().min(1),
  role: z.enum(APP_ROLES),
  scopeType: scopeTypeSchema,
  scopeId: z.string().uuid().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const actor = await requireAuthSession(request.headers);
    const url = new URL(request.url);
    const scopeType = scopeTypeSchema.parse(url.searchParams.get("scopeType") ?? "global");
    const rawScopeId = url.searchParams.get("scopeId");
    const scopeId = rawScopeId ? z.string().uuid().parse(rawScopeId) : null;

    const assignments = await listScopedRoleAssignments({
      actor,
      scopeType,
      scopeId,
    });

    return NextResponse.json({ assignments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAuthSession(request.headers);
    const body = assignRoleSchema.parse(await request.json());

    const assignment = await assignScopedRole({
      actor,
      targetUserId: body.targetUserId,
      role: body.role,
      scopeType: body.scopeType,
      scopeId: body.scopeId ?? null,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true, assignment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await requireAuthSession(request.headers);
    const url = new URL(request.url);
    const assignmentId = z.string().uuid().parse(url.searchParams.get("assignmentId"));

    await revokeScopedRole({
      actor,
      assignmentId,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
