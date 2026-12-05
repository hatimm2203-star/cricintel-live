import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/http";
import { requireAuthSession } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ctx = await requireAuthSession(request.headers);
    return NextResponse.json({
      user: {
        id: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        image: ctx.user.image,
      },
      assignments: ctx.assignments,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
