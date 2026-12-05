import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/http";
import { mintMatchTokenRequest } from "@/lib/realtime/ably";
import { AuthGuardError, requireAnyScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const matchId = z.string().uuid().parse(url.searchParams.get("matchId"));
    const scope = z.enum(["live", "ops"]).parse(url.searchParams.get("scope") ?? "live");

    let clientId = `viewer-${crypto.randomUUID().slice(0, 8)}`;

    if (scope === "ops") {
      const actor = await requireAnyScopedPermission(
        ["scoring.record", "match.toss", "match.status_update", "match.finalize"],
        { scopeType: "match", scopeId: matchId },
        request.headers,
      );
      clientId = `official-${actor.user.id}`;
    }

    const result = await mintMatchTokenRequest({
      matchId,
      scope,
      clientId,
    });

    if (!result.enabled) {
      return NextResponse.json(result, { status: 200 });
    }

    // Ably Realtime authUrl expects either TokenRequest JSON directly or wrapped;
    // return TokenRequest fields cleanly at top-level alongside metadata when requested.
    if (url.searchParams.get("raw") === "1") {
      return NextResponse.json(result.tokenRequest);
    }

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return handleApiError(new AuthGuardError(400, "Invalid matchId or scope"));
    }
    return handleApiError(error);
  }
}
