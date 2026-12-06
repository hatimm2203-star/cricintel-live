import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  auditLogs,
  matches,
  mediaAssets,
  players,
  standings,
  teamSquadMembers,
  teams,
  tournamentRules,
  tournamentTeams,
  tournaments,
} from "@/lib/db/schema";
import { getClientIp, handleApiError } from "@/lib/http";
import {
  TCL_AUCTION_PLAYERS,
  TCL_AUCTION_TEAMS,
  TCL_AUCTION_TOURNAMENT,
} from "@/lib/auction/tcl-2026";
import { requireScopedPermission } from "@/lib/rbac/server";

export const dynamic = "force-dynamic";

function mapAuctionRole(
  raw: string | undefined,
): "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter" {
  const s = String(raw ?? "").toLowerCase();
  if (s.includes("wicket") || s === "wk") return "wicketkeeper_batter";
  if (s.includes("all")) return "all_rounder";
  if (s.includes("bowl")) return "bowler";
  return "batter";
}

function makeShortCode(name: string, idx: number): string {
  const words = name
    .replace(/[^a-zA-Z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 3) {
    return `${words[0]![0]}${words[1]![0]}${words[2]![0]}`.toUpperCase();
  }
  if (words.length === 2) {
    return `${words[0]!.slice(0, 2)}${words[1]!.slice(0, 1)}`.toUpperCase();
  }
  return (words[0]?.slice(0, 3) || `T${idx + 1}`).toUpperCase();
}

const importSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("tcl_auction"),
    tournamentId: z.string().uuid().optional(),
    replaceExisting: z.boolean().default(true),
  }),
  z.object({
    mode: z.literal("csv"),
    tournamentId: z.string().uuid().optional(),
    teamId: z.string().uuid().optional(),
    csvText: z.string().min(2),
  }),
  z.object({
    mode: z.literal("json_sheets"),
    tournamentId: z.string().uuid().optional(),
    replaceExisting: z.boolean().default(false),
    snapshot: z.object({
      seasonLabel: z.string().optional(),
      teams: z.array(
        z.object({
          name: z.string().min(2),
          primary_color: z.string().optional(),
          logo_url: z.string().nullable().optional(),
          players: z.array(
            z.object({
              name: z.string().min(2),
              role: z.string().optional(),
              photo_url: z.string().nullable().optional(),
            }),
          ),
        }),
      ),
    }),
  }),
]);

export async function POST(request: Request) {
  try {
    const actor = await requireScopedPermission(
      "tournament.manage",
      { scopeType: "global" },
      request.headers,
    );
    const body = importSchema.parse(await request.json());
    const db = getDb();

    const result = await db.transaction(async (tx) => {
      if (
        (body.mode === "tcl_auction" || body.mode === "json_sheets") &&
        body.replaceExisting
      ) {
        await tx.delete(teamSquadMembers);
        await tx.delete(matches);
        await tx.delete(standings);
        await tx.delete(tournamentTeams);
        await tx.delete(players);
        await tx.delete(teams);
        await tx.delete(tournaments);
      }

      let targetTournamentId = body.mode !== "tcl_auction" ? body.tournamentId : body.tournamentId;

      if (!targetTournamentId) {
        const [existingTournament] = await tx
          .select({ id: tournaments.id })
          .from(tournaments)
          .orderBy(desc(tournaments.createdAt))
          .limit(1);

        if (existingTournament && body.mode !== "tcl_auction") {
          targetTournamentId = existingTournament.id;
        } else {
          const [createdTournament] = await tx
            .insert(tournaments)
            .values({
              name:
                body.mode === "json_sheets" && body.snapshot.seasonLabel
                  ? body.snapshot.seasonLabel
                  : TCL_AUCTION_TOURNAMENT.name,
              slug: `${TCL_AUCTION_TOURNAMENT.slug}-${Date.now().toString().slice(-4)}`,
              season: TCL_AUCTION_TOURNAMENT.season,
              format: TCL_AUCTION_TOURNAMENT.format,
              status: "active",
              createdBy: actor.user.id,
            })
            .onConflictDoNothing()
            .returning();

          if (createdTournament) {
            targetTournamentId = createdTournament.id;
            await tx.insert(tournamentRules).values({
              tournamentId: createdTournament.id,
              oversPerInnings: TCL_AUCTION_TOURNAMENT.oversPerInnings,
            });
          } else {
            const [fallback] = await tx
              .select({ id: tournaments.id })
              .from(tournaments)
              .limit(1);
            targetTournamentId = fallback!.id;
          }
        }
      }

      if (body.mode === "csv") {
        const lines = body.csvText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        const existingTeams = await tx.select().from(teams);
        const teamByName = new Map(existingTeams.map((t) => [t.name.toLowerCase(), t]));
        const teamByCode = new Map(existingTeams.map((t) => [t.shortCode.toLowerCase(), t]));

        let importedPlayers = 0;
        for (const line of lines) {
          const parts = line.split(",").map((s) => s.trim());
          const name = parts[0];
          if (!name || name.length < 2 || name.toLowerCase() === "name") continue;
          const playingRole = mapAuctionRole(parts[1]);
          const teamHint = parts[2];
          let resolvedTeamId = body.teamId ?? null;
          if (!resolvedTeamId && teamHint) {
            resolvedTeamId =
              teamByName.get(teamHint.toLowerCase())?.id ??
              teamByCode.get(teamHint.toLowerCase())?.id ??
              null;
          }

          const [player] = await tx
            .insert(players)
            .values({
              fullName: name,
              displayName: name.slice(0, 40),
              playingRole,
            })
            .returning();

          if (targetTournamentId && resolvedTeamId) {
            await tx
              .insert(teamSquadMembers)
              .values({
                tournamentId: targetTournamentId,
                teamId: resolvedTeamId,
                playerId: player.id,
                squadRole: "player",
                isActive: true,
              })
              .onConflictDoNothing();
          }
          importedPlayers += 1;
        }

        return { tournamentId: targetTournamentId, teamsImported: 0, playersImported: importedPlayers };
      }

      const sourceTeams =
        body.mode === "tcl_auction"
          ? TCL_AUCTION_TEAMS.map((t) => ({
              name: t.name,
              shortCode: t.shortCode,
              primaryColor: t.primaryColor,
              logoUrl: t.logoUrl,
              players: TCL_AUCTION_PLAYERS.filter((p) => p.teamShortCode === t.shortCode).map(
                (p) => ({
                  name: p.name,
                  playingRole: p.playingRole,
                  photoUrl: p.photoUrl,
                }),
              ),
            }))
          : body.snapshot.teams.map((t, idx) => ({
              name: t.name.trim(),
              shortCode: makeShortCode(t.name, idx),
              primaryColor:
                t.primary_color && /^#[0-9a-fA-F]{6}$/.test(t.primary_color)
                  ? t.primary_color
                  : "#2563EB",
              logoUrl: t.logo_url ?? null,
              players: t.players.map((p) => ({
                name: p.name.trim(),
                playingRole: mapAuctionRole(p.role),
                photoUrl: p.photo_url ?? null,
              })),
            }));

      let teamsImported = 0;
      let playersImported = 0;

      for (const teamInput of sourceTeams) {
        let logoAssetId: string | null = null;
        if (teamInput.logoUrl) {
          const [asset] = await tx
            .insert(mediaAssets)
            .values({
              blobUrl: teamInput.logoUrl,
              pathname: `auction/logo-${teamInput.shortCode}`,
              contentType: "image/jpeg",
              byteSize: 0,
              entityType: "team_logo",
              uploadedBy: actor.user.id,
            })
            .returning();
          logoAssetId = asset.id;
        }

        const [teamRow] = await tx
          .insert(teams)
          .values({
            name: teamInput.name,
            shortCode: teamInput.shortCode,
            primaryColor: teamInput.primaryColor,
            logoAssetId,
            createdBy: actor.user.id,
          })
          .onConflictDoUpdate({
            target: teams.shortCode,
            set: {
              name: teamInput.name,
              primaryColor: teamInput.primaryColor,
              ...(logoAssetId ? { logoAssetId } : {}),
            },
          })
          .returning();

        teamsImported += 1;

        await tx
          .insert(tournamentTeams)
          .values({
            tournamentId: targetTournamentId,
            teamId: teamRow.id,
          })
          .onConflictDoNothing();

        await tx
          .insert(standings)
          .values({
            tournamentId: targetTournamentId,
            teamId: teamRow.id,
          })
          .onConflictDoNothing();

        for (const pInput of teamInput.players) {
          let photoAssetId: string | null = null;
          if (pInput.photoUrl) {
            const [asset] = await tx
              .insert(mediaAssets)
              .values({
                blobUrl: pInput.photoUrl,
                pathname: `auction/player-${Date.now()}-${playersImported}`,
                contentType: "image/jpeg",
                byteSize: 0,
                entityType: "player_photo",
                uploadedBy: actor.user.id,
              })
              .returning();
            photoAssetId = asset.id;
          }

          const [playerRow] = await tx
            .insert(players)
            .values({
              fullName: pInput.name,
              displayName: pInput.name.slice(0, 40),
              playingRole: pInput.playingRole,
              photoAssetId,
            })
            .returning();

          await tx
            .insert(teamSquadMembers)
            .values({
              tournamentId: targetTournamentId,
              teamId: teamRow.id,
              playerId: playerRow.id,
              squadRole: "player",
              isActive: true,
            })
            .onConflictDoNothing();

          playersImported += 1;
        }
      }

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "auction.imported",
        resourceType: "tournament",
        resourceId: targetTournamentId,
        metadataJson: { mode: body.mode, teamsImported, playersImported },
        ipAddress: getClientIp(request),
      });

      return { tournamentId: targetTournamentId, teamsImported, playersImported };
    });

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
