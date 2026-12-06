import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { mediaAssets } from "./media";
import {
  battingStyleEnum,
  bowlingStyleEnum,
  playingRoleEnum,
  squadRoleEnum,
  tournamentFormatEnum,
  tournamentStatusEnum,
} from "./enums";

export interface PowerplayWindow {
  label: string;
  startOver: number;
  endOver: number;
  maxFieldersOutsideCircle: number;
}

export const tournaments = pgTable(
  "tournaments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    season: text("season").notNull(),
    format: tournamentFormatEnum("format").default("T20").notNull(),
    status: tournamentStatusEnum("status").default("draft").notNull(),
    description: text("description"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    bannerAssetId: uuid("banner_asset_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("tournaments_status_idx").on(table.status)],
);

export const tournamentRules = pgTable("tournament_rules", {
  tournamentId: uuid("tournament_id")
    .primaryKey()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  oversPerInnings: integer("overs_per_innings").default(20).notNull(),
  maxOversPerBowler: integer("max_overs_per_bowler").default(4).notNull(),
  ballsPerOver: integer("balls_per_over").default(6).notNull(),
  wideRuns: integer("wide_runs").default(1).notNull(),
  noballRuns: integer("noball_runs").default(1).notNull(),
  freeHitOnNoball: boolean("free_hit_on_noball").default(true).notNull(),
  superOverEnabled: boolean("super_over_enabled").default(true).notNull(),
  winPoints: integer("win_points").default(2).notNull(),
  tiePoints: integer("tie_points").default(1).notNull(),
  nrPoints: integer("nr_points").default(1).notNull(),
  powerplayOversJson: jsonb("powerplay_overs_json")
    .$type<PowerplayWindow[]>()
    .default([
      { label: "Powerplay 1", startOver: 1, endOver: 6, maxFieldersOutsideCircle: 2 },
    ])
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const tournamentGroups = pgTable(
  "tournament_groups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("tournament_groups_name_uidx").on(table.tournamentId, table.name),
  ],
);

export const teams = pgTable(
  "teams",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    shortCode: text("short_code").notNull().unique(),
    primaryColor: text("primary_color").default("#10b981").notNull(),
    secondaryColor: text("secondary_color").default("#0f172a").notNull(),
    logoAssetId: uuid("logo_asset_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    captainUserId: text("captain_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("teams_captain_user_idx").on(table.captainUserId)],
);

export const tournamentTeams = pgTable(
  "tournament_teams",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => tournamentGroups.id, {
      onDelete: "set null",
    }),
    seedOrder: integer("seed_order"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("tournament_teams_uidx").on(table.tournamentId, table.teamId),
    index("tournament_teams_group_idx").on(table.groupId),
  ],
);

export const players = pgTable(
  "players",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    displayName: text("display_name").notNull(),
    battingStyle: battingStyleEnum("batting_style").default("right_hand").notNull(),
    bowlingStyle: bowlingStyleEnum("bowling_style").default("none").notNull(),
    playingRole: playingRoleEnum("playing_role").default("batter").notNull(),
    jerseyNumber: integer("jersey_number"),
    photoAssetId: uuid("photo_asset_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    careerStatsJson: jsonb("career_stats_json").$type<Record<string, string | number | null>>(),
    auctionSoldPrice: integer("auction_sold_price"),
    dateOfBirth: date("date_of_birth"),
    nationality: text("nationality"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("players_user_idx").on(table.userId),
    index("players_display_name_idx").on(table.displayName),
  ],
);

export const teamSquadMembers = pgTable(
  "team_squad_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    squadRole: squadRoleEnum("squad_role").default("player").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    registeredAt: timestamp("registered_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("team_squad_members_uidx").on(
      table.tournamentId,
      table.teamId,
      table.playerId,
    ),
    index("team_squad_members_player_idx").on(table.playerId),
  ],
);
