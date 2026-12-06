import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { matchStatusEnum, officialRoleEnum, tossDecisionEnum } from "./enums";
import { players, teams, tournamentGroups, tournaments } from "./tournaments";

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => tournamentGroups.id, {
      onDelete: "set null",
    }),
    matchNumber: integer("match_number").notNull(),
    stageLabel: text("stage_label").default("League").notNull(),
    homeTeamId: uuid("home_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    awayTeamId: uuid("away_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    venue: text("venue").notNull(),
    scheduledStart: timestamp("scheduled_start", { withTimezone: true }).notNull(),
    status: matchStatusEnum("status").default("scheduled").notNull(),
    tossWinnerTeamId: uuid("toss_winner_team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    tossDecision: tossDecisionEnum("toss_decision"),
    winnerTeamId: uuid("winner_team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    isTie: boolean("is_tie").default(false).notNull(),
    isNoResult: boolean("is_no_result").default(false).notNull(),
    resultSummary: text("result_summary"),
    currentInningsNumber: integer("current_innings_number").default(1).notNull(),
    playingXiLocked: boolean("playing_xi_locked").default(false).notNull(),
    lockVersion: integer("lock_version").default(0).notNull(),
    youtubeLiveUrl: text("youtube_live_url"),
    youtubeBroadcastStatus: text("youtube_broadcast_status").default("scheduled").notNull(),
    finalizedBy: text("finalized_by").references(() => users.id, { onDelete: "set null" }),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("matches_tournament_status_idx").on(table.tournamentId, table.status),
    index("matches_scheduled_start_idx").on(table.scheduledStart),
  ],
);

export const matchOfficials = pgTable(
  "match_officials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    officialRole: officialRoleEnum("official_role").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("match_officials_uidx").on(table.matchId, table.userId, table.officialRole),
    index("match_officials_user_idx").on(table.userId),
  ],
);

export const matchPlayingXis = pgTable(
  "match_playing_xis",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    battingOrderHint: integer("batting_order_hint").notNull(),
    isCaptain: boolean("is_captain").default(false).notNull(),
    isWicketkeeper: boolean("is_wicketkeeper").default(false).notNull(),
    isSubstitute: boolean("is_substitute").default(false).notNull(),
    submittedBy: text("submitted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("match_playing_xis_uidx").on(table.matchId, table.teamId, table.playerId),
    index("match_playing_xis_match_team_idx").on(table.matchId, table.teamId),
  ],
);
