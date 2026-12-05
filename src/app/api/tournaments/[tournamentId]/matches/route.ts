import { NextResponse } from "next/server";
import { asc, and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  matches,
  teams,
  tournamentTeams,
} from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import { AuthGuardError, requireScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

const createFixtureSchema = z.object({
  homeTeamId: z.string().uuid(),
  awayTeamId: z.string().uuid(),
  groupId: z.string().uuid().nullable().optional(),
  matchNumber: z.number().int().min(1).max(1000),
  stageLabel: z.string().min(2).max(50).default("League"),
  venue: z.string().min(2).max(120),
  scheduledStart: z.string().datetime(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await context.params;
    const validTid = z.string().uuid().parse(tournamentId);
    const db = getDb();

    const fixtureRows = await db
      .select({
        id: matches.id,
        matchNumber: matches.matchNumber,
        stageLabel: matches.stageLabel,
        venue: matches.venue,
        scheduledStart: matches.scheduledStart,
        status: matches.status,
        homeTeamId: matches.homeTeamId,
        awayTeamId: matches.awayTeamId,
        playingXiLocked: matches.playingXiLocked,
        resultSummary: matches.resultSummary,
      })
      .from(matches)
      .where(eq(matches.tournamentId, validTid))
      .orderBy(asc(matches.matchNumber), asc(matches.scheduledStart));

    const teamRows = await db
      .select({ id: teams.id, name: teams.name, shortCode: teams.shortCode })
      .from(teams);
    const teamMap = new Map(teamRows.map((t) => [t.id, t]));

    return NextResponse.json({
      matches: fixtureRows.map((m) => ({
        ...m,
        homeTeam: teamMap.get(m.homeTeamId) ?? null,
        awayTeam: teamMap.get(m.awayTeamId) ?? null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await context.params;
    const validTid = z.string().uuid().parse(tournamentId);
    const actor = await requireScopedPermission(
      "fixture.manage",
      { scopeType: "tournament", scopeId: validTid },
      request.headers,
    );

    const body = createFixtureSchema.parse(await request.json());
    if (body.homeTeamId === body.awayTeamId) {
      throw new AuthGuardError(400, "Home and away teams must be different");
    }

    const db = getDb();
    const enrolled = await db
      .select({ teamId: tournamentTeams.teamId })
      .from(tournamentTeams)
      .where(
        and(
          eq(tournamentTeams.tournamentId, validTid),
          inArray(tournamentTeams.teamId, [body.homeTeamId, body.awayTeamId]),
        ),
      );

    if (enrolled.length !== 2) {
      throw new AuthGuardError(
        400,
        "Both home and away teams must be enrolled in this tournament",
      );
    }

    const [created] = await db.transaction(async (tx) => {
      const [match] = await tx
        .insert(matches)
        .values({
          tournamentId: validTid,
          groupId: body.groupId ?? null,
          matchNumber: body.matchNumber,
          stageLabel: body.stageLabel.trim(),
          homeTeamId: body.homeTeamId,
          awayTeamId: body.awayTeamId,
          venue: body.venue.trim(),
          scheduledStart: new Date(body.scheduledStart),
          status: "scheduled",
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "fixture.created",
        resourceType: "match",
        resourceId: match.id,
        metadataJson: {
          tournamentId: validTid,
          matchNumber: match.matchNumber,
          homeTeamId: match.homeTeamId,
          awayTeamId: match.awayTeamId,
        },
        ipAddress: getClientIp(request),
      });

      return [match];
    });

    return NextResponse.json({ match: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
