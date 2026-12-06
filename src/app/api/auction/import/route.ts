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
              sold_price: z.number().nullable().optional(),
              stats: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).nullable().optional(),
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
        await tx.delete(tournaments);
        await tx.delete(players);
        await tx.delete(teams);
      }

      let targetTournamentId = body.tournamentId;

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

        const toInsert: Array<{
          fullName: string;
          displayName: string;
          playingRole: "batter" | "bowler" | "all_rounder" | "wicketkeeper_batter";
          resolvedTeamId: string | null;
        }> = [];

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
          toInsert.push({
            fullName: name,
            displayName: name.slice(0, 40),
            playingRole,
            resolvedTeamId,
          });
        }

        if (toInsert.length > 0) {
          const insertedPlayers = await tx
            .insert(players)
            .values(
              toInsert.map((p) => ({
                fullName: p.fullName,
                displayName: p.displayName,
                playingRole: p.playingRole,
              })),
            )
            .returning();

          const squadRows = insertedPlayers
            .map((player, idx) =>
              targetTournamentId && toInsert[idx]?.resolvedTeamId
                ? {
                    tournamentId: targetTournamentId,
                    teamId: toInsert[idx]!.resolvedTeamId!,
                    playerId: player.id,
                    squadRole: "player" as const,
                    isActive: true,
                  }
                : null,
            )
            .filter((r): r is NonNullable<typeof r> => Boolean(r));

          if (squadRows.length > 0) {
            await tx.insert(teamSquadMembers).values(squadRows).onConflictDoNothing();
          }
        }

        return {
          tournamentId: targetTournamentId,
          teamsImported: 0,
          playersImported: toInsert.length,
        };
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
                  soldPrice: p.soldPrice,
                  stats: p.stats,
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
                soldPrice: typeof p.sold_price === "number" ? p.sold_price : null,
                stats: p.stats && Object.keys(p.stats).length > 0 ? p.stats : null,
              })),
            }));

      // 1. Batch insert team logo assets
      const teamsWithLogos = sourceTeams.filter((t) => Boolean(t.logoUrl));
      const insertedTeamLogos =
        teamsWithLogos.length > 0
          ? await tx
              .insert(mediaAssets)
              .values(
                teamsWithLogos.map((t) => ({
                  blobUrl: t.logoUrl!,
                  pathname: `auction/logo-${t.shortCode}`,
                  contentType: "image/jpeg",
                  byteSize: 0,
                  entityType: "team_logo",
                  uploadedBy: actor.user.id,
                })),
              )
              .returning()
          : [];
      const logoAssetByCode = new Map(
        teamsWithLogos.map((t, idx) => [t.shortCode, insertedTeamLogos[idx]!.id]),
      );

      // 2. Batch upsert teams
      const teamRows: Array<{
        id: string;
        name: string;
        shortCode: string;
        primaryColor: string;
        logoUrl: string | null;
      }> = [];
      for (const teamInput of sourceTeams) {
        const logoAssetId = logoAssetByCode.get(teamInput.shortCode) ?? null;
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
          .returning({
            id: teams.id,
            name: teams.name,
            shortCode: teams.shortCode,
            primaryColor: teams.primaryColor,
          });
        teamRows.push({ ...teamRow, logoUrl: teamInput.logoUrl ?? null });
      }
      const teamIdByCode = new Map(teamRows.map((t) => [t.shortCode, t.id]));

      if (teamRows.length > 0) {
        await tx
          .insert(tournamentTeams)
          .values(
            teamRows.map((t) => ({
              tournamentId: targetTournamentId,
              teamId: t.id,
            })),
          )
          .onConflictDoNothing();

        await tx
          .insert(standings)
          .values(
            teamRows.map((t) => ({
              tournamentId: targetTournamentId,
              teamId: t.id,
            })),
          )
          .onConflictDoNothing();
      }

      // 3. Batch insert player photos + players + squad enrollments
      const flatPlayers = sourceTeams.flatMap((t) =>
        t.players.map((p) => ({
          ...p,
          teamId: teamIdByCode.get(t.shortCode)!,
        })),
      );

      const playersWithPhotos = flatPlayers
        .map((p, idx) => (p.photoUrl ? { idx, photoUrl: p.photoUrl } : null))
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const insertedPhotoAssets =
        playersWithPhotos.length > 0
          ? await tx
              .insert(mediaAssets)
              .values(
                playersWithPhotos.map((p) => ({
                  blobUrl: p.photoUrl,
                  pathname: `auction/player-${Date.now()}-${p.idx}`,
                  contentType: "image/jpeg",
                  byteSize: 0,
                  entityType: "player_photo",
                  uploadedBy: actor.user.id,
                })),
              )
              .returning()
          : [];

      const photoAssetByIndex = new Map(
        playersWithPhotos.map((p, idx) => [p.idx, insertedPhotoAssets[idx]!.id]),
      );

      const insertedPlayers =
        flatPlayers.length > 0
          ? await tx
              .insert(players)
              .values(
                flatPlayers.map((p, idx) => ({
                  fullName: p.name,
                  displayName: p.name.slice(0, 40),
                  playingRole: p.playingRole,
                  photoAssetId: photoAssetByIndex.get(idx) ?? null,
                  careerStatsJson: p.stats ?? null,
                  auctionSoldPrice: p.soldPrice ?? null,
                })),
              )
              .returning({ id: players.id })
          : [];

      if (insertedPlayers.length > 0) {
        await tx
          .insert(teamSquadMembers)
          .values(
            insertedPlayers.map((row, idx) => ({
              tournamentId: targetTournamentId,
              teamId: flatPlayers[idx]!.teamId,
              playerId: row.id,
              squadRole: "player" as const,
              isActive: true,
            })),
          )
          .onConflictDoNothing();
      }

      await tx.insert(auditLogs).values({
        actorUserId: actor.user.id,
        action: "auction.imported",
        resourceType: "tournament",
        resourceId: targetTournamentId,
        metadataJson: {
          mode: body.mode,
          teamsImported: teamRows.length,
          playersImported: insertedPlayers.length,
        },
        ipAddress: getClientIp(request),
      });

      return {
        tournamentId: targetTournamentId,
        teamsImported: teamRows.length,
        playersImported: insertedPlayers.length,
        teams: teamRows,
        players: insertedPlayers.map((row, idx) => ({
          id: row.id,
          fullName: flatPlayers[idx]!.name,
          displayName: flatPlayers[idx]!.name.slice(0, 40),
          playingRole: flatPlayers[idx]!.playingRole,
          photoUrl: flatPlayers[idx]!.photoUrl ?? null,
          teamId: flatPlayers[idx]!.teamId,
          careerStatsJson: flatPlayers[idx]!.stats ?? null,
          auctionSoldPrice: flatPlayers[idx]!.soldPrice ?? null,
        })),
      };
    });

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
