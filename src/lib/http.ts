import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthGuardError } from "./rbac/server";

export function handleApiError(error: unknown) {
  if (error instanceof AuthGuardError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 },
    );
  }
  console.error("[api] Unhandled server error:", error instanceof Error ? error.message : "unknown");
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || null;
  }
  return request.headers.get("x-real-ip")?.trim() || null;
}
