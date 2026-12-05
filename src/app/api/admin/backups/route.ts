import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  deliveries,
  deliveryCorrections,
  innings,
  matches,
  standings,
  teamSquadMembers,
  teams,
  tournamentRules,
  tournamentTeams,
  tournaments,
} from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

/**
 * Logical JSON snapshot backup export.
 * Explicitly excludes credentials, session tokens, passwords, and private user PII.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawTid = url.searchParams.get("tournamentId");
    const tournamentId = rawTid ? z.string().uuid().parse(rawTid) : null;

    const actor = await requireScopedPermission(
      "backup.export",
      tournamentId
        ? { scopeType: "tournament", scopeId: tournamentId }
        : { scopeType: "global" },
      request.headers,
    );

    const db = getDb();
    const tournamentRows = tournamentId
      ? await db.select().from(tournaments).where(eq(tournaments.id, tournamentId))
      : await db.select().from(tournaments);

    const tids = tournamentRows.map((t) => t.id);

    const [
      rulesRows,
      enrolledRows,
      squadRows,
      standingsRows,
      matchRows,
    ] =
      tids.length > 0
        ? await Promise.all([
            db.select().from(tournamentRules).where(inArray(tournamentRules.tournamentId, tids)),
            db.select().from(tournamentTeams).where(inArray(tournamentTeams.tournamentId, tids)),
            db.select().from(teamSquadMembers).where(inArray(teamSquadMembers.tournamentId, tids)),
            db.select().from(standings).where(inArray(standings.tournamentId, tids)),
            db.select().from(matches).where(inArray(matches.tournamentId, tids)),
          ])
        : [[], [], [], [], []];

    const matchIds = matchRows.map((m) => m.id);
    const teamIds = Array.from(new Set(enrolledRows.map((e) => e.teamId)));

    const [teamRows, inningsRows, deliveryRows, correctionRows] = await Promise.all([
      teamIds.length > 0 ? db.select().from(teams).where(inArray(teams.id, teamIds)) : [],
      matchIds.length > 0 ? db.select().from(innings).where(inArray(innings.matchId, matchIds)) : [],
      matchIds.length > 0
        ? db.select().from(deliveries).where(inArray(deliveries.matchId, matchIds))
        : [],
      matchIds.length > 0
        ? db
            .select()
            .from(deliveryCorrections)
            .where(inArray(deliveryCorrections.matchId, matchIds))
        : [],
    ]);

    await db.insert(auditLogs).values({
      actorUserId: actor.user.id,
      action: "backup.exported",
      resourceType: tournamentId ? "tournament" : "platform",
      resourceId: tournamentId ?? "all",
      metadataJson: {
        tournamentCount: tournamentRows.length,
        matchCount: matchRows.length,
        deliveryCount: deliveryRows.length,
      },
      ipAddress: getClientIp(request),
    });

    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      scope: tournamentId ? { tournamentId } : { global: true },
      tournaments: tournamentRows,
      tournamentRules: rulesRows,
      teams: teamRows,
      tournamentTeams: enrolledRows,
      squadMembers: squadRows,
      standings: standingsRows,
      matches: matchRows,
      innings: inningsRows,
      deliveries: deliveryRows,
      deliveryCorrections: correctionRows,
    };

    const filename = tournamentId
      ? `cricintel-backup-${tournamentId.slice(0, 8)}.json`
      : "cricintel-platform-backup.json";

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return handleApiError(new AuthGuardError(400, "Invalid tournamentId"));
    }
    return handleApiError(error);
  }
}
