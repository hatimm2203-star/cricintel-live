import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import {
  commentaryAuthorTypeEnum,
  correctionActionEnum,
  extraTypeEnum,
  inningsStatusEnum,
  wicketTypeEnum,
} from "./enums";
import { matches } from "./matches";
import { players, teams, tournamentGroups, tournaments } from "./tournaments";

export const innings = pgTable(
  "innings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsNumber: integer("innings_number").notNull(),
    battingTeamId: uuid("batting_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    bowlingTeamId: uuid("bowling_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    status: inningsStatusEnum("status").default("not_started").notNull(),
    maxOvers: integer("max_overs").default(20).notNull(),
    totalRuns: integer("total_runs").default(0).notNull(),
    totalWickets: integer("total_wickets").default(0).notNull(),
    legalBalls: integer("legal_balls").default(0).notNull(),
    extrasTotal: integer("extras_total").default(0).notNull(),
    widesTotal: integer("wides_total").default(0).notNull(),
    noballsTotal: integer("noballs_total").default(0).notNull(),
    byesTotal: integer("byes_total").default(0).notNull(),
    legbyesTotal: integer("legbyes_total").default(0).notNull(),
    penaltiesTotal: integer("penalties_total").default(0).notNull(),
    targetRuns: integer("target_runs"),
    strikerId: uuid("striker_id").references(() => players.id, { onDelete: "set null" }),
    nonStrikerId: uuid("non_striker_id").references(() => players.id, {
      onDelete: "set null",
    }),
    currentBowlerId: uuid("current_bowler_id").references(() => players.id, {
      onDelete: "set null",
    }),
    previousBowlerId: uuid("previous_bowler_id").references(() => players.id, {
      onDelete: "set null",
    }),
    isFreeHitNext: boolean("is_free_hit_next").default(false).notNull(),
    lastSequenceNumber: integer("last_sequence_number").default(0).notNull(),
    isSuperOver: boolean("is_super_over").default(false).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("innings_match_number_uidx").on(table.matchId, table.inningsNumber),
    index("innings_match_status_idx").on(table.matchId, table.status),
  ],
);

export const deliveries = pgTable(
  "deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsId: uuid("innings_id")
      .notNull()
      .references(() => innings.id, { onDelete: "cascade" }),
    sequenceNumber: integer("sequence_number").notNull(),
    overNumber: integer("over_number").notNull(),
    ballInOver: integer("ball_in_over").notNull(),
    legalBallNumber: integer("legal_ball_number"),
    strikerId: uuid("striker_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    nonStrikerId: uuid("non_striker_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    bowlerId: uuid("bowler_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    runsBatter: integer("runs_batter").default(0).notNull(),
    extraType: extraTypeEnum("extra_type").default("none").notNull(),
    runsExtras: integer("runs_extras").default(0).notNull(),
    totalRunsOnBall: integer("total_runs_on_ball").default(0).notNull(),
    isLegalDelivery: boolean("is_legal_delivery").default(true).notNull(),
    isFreeHit: boolean("is_free_hit").default(false).notNull(),
    isFour: boolean("is_four").default(false).notNull(),
    isSix: boolean("is_six").default(false).notNull(),
    isWicket: boolean("is_wicket").default(false).notNull(),
    wicketType: wicketTypeEnum("wicket_type").default("none").notNull(),
    dismissedPlayerId: uuid("dismissed_player_id").references(() => players.id, {
      onDelete: "set null",
    }),
    fielderId: uuid("fielder_id").references(() => players.id, { onDelete: "set null" }),
    pitchX: numeric("pitch_x", { precision: 5, scale: 2 }),
    pitchY: numeric("pitch_y", { precision: 5, scale: 2 }),
    shotZone: text("shot_zone"),
    noBallReason: text("no_ball_reason"),
    idempotencyKey: text("idempotency_key").notNull(),
    clientRecordedAt: timestamp("client_recorded_at", { withTimezone: true }),
    recordedBy: text("recorded_by").references(() => users.id, { onDelete: "set null" }),
    isDeleted: boolean("is_deleted").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("deliveries_idempotency_uidx").on(table.inningsId, table.idempotencyKey),
    uniqueIndex("deliveries_active_seq_uidx")
      .on(table.inningsId, table.sequenceNumber)
      .where(sql`${table.isDeleted} = false`),
    index("deliveries_match_seq_idx").on(table.matchId, table.sequenceNumber),
  ],
);

export const deliveryCorrections = pgTable(
  "delivery_corrections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsId: uuid("innings_id")
      .notNull()
      .references(() => innings.id, { onDelete: "cascade" }),
    targetDeliveryId: uuid("target_delivery_id")
      .notNull()
      .references(() => deliveries.id, { onDelete: "cascade" }),
    actionType: correctionActionEnum("action_type").notNull(),
    beforeSnapshotJson: jsonb("before_snapshot_json").$type<Record<string, unknown>>().notNull(),
    afterSnapshotJson: jsonb("after_snapshot_json").$type<Record<string, unknown>>().notNull(),
    reason: text("reason").notNull(),
    correctedBy: text("corrected_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("delivery_corrections_match_idx").on(table.matchId, table.createdAt),
    index("delivery_corrections_target_idx").on(table.targetDeliveryId),
  ],
);

export const battingScorecards = pgTable(
  "batting_scorecards",
  {
    inningsId: uuid("innings_id")
      .notNull()
      .references(() => innings.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    battingPosition: integer("batting_position").notNull(),
    runs: integer("runs").default(0).notNull(),
    ballsFaced: integer("balls_faced").default(0).notNull(),
    fours: integer("fours").default(0).notNull(),
    sixes: integer("sixes").default(0).notNull(),
    dots: integer("dots").default(0).notNull(),
    isOut: boolean("is_out").default(false).notNull(),
    dismissalText: text("dismissal_text").default("not out").notNull(),
    bowlerId: uuid("bowler_id").references(() => players.id, { onDelete: "set null" }),
    fielderId: uuid("fielder_id").references(() => players.id, { onDelete: "set null" }),
  },
  (table) => [
    primaryKey({ columns: [table.inningsId, table.playerId] }),
    index("batting_scorecards_pos_idx").on(table.inningsId, table.battingPosition),
  ],
);

export const bowlingScorecards = pgTable(
  "bowling_scorecards",
  {
    inningsId: uuid("innings_id")
      .notNull()
      .references(() => innings.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    bowlingOrder: integer("bowling_order").notNull(),
    legalBalls: integer("legal_balls").default(0).notNull(),
    maidens: integer("maidens").default(0).notNull(),
    runsConceded: integer("runs_conceded").default(0).notNull(),
    wickets: integer("wickets").default(0).notNull(),
    wides: integer("wides").default(0).notNull(),
    noballs: integer("noballs").default(0).notNull(),
    dots: integer("dots").default(0).notNull(),
    foursConceded: integer("fours_conceded").default(0).notNull(),
    sixesConceded: integer("sixes_conceded").default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.inningsId, table.playerId] }),
    index("bowling_scorecards_order_idx").on(table.inningsId, table.bowlingOrder),
  ],
);

export const partnerships = pgTable(
  "partnerships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    inningsId: uuid("innings_id")
      .notNull()
      .references(() => innings.id, { onDelete: "cascade" }),
    wicketNumber: integer("wicket_number").notNull(),
    batter1Id: uuid("batter_1_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    batter2Id: uuid("batter_2_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    runs: integer("runs").default(0).notNull(),
    balls: integer("balls").default(0).notNull(),
    batter1Runs: integer("batter_1_runs").default(0).notNull(),
    batter2Runs: integer("batter_2_runs").default(0).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
  },
  (table) => [
    uniqueIndex("partnerships_innings_wicket_uidx").on(table.inningsId, table.wicketNumber),
  ],
);

export const fallOfWickets = pgTable(
  "fall_of_wickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    inningsId: uuid("innings_id")
      .notNull()
      .references(() => innings.id, { onDelete: "cascade" }),
    wicketNumber: integer("wicket_number").notNull(),
    scoreAtFall: integer("score_at_fall").notNull(),
    legalBallsAtFall: integer("legal_balls_at_fall").notNull(),
    dismissedPlayerId: uuid("dismissed_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    deliveryId: uuid("delivery_id")
      .notNull()
      .references(() => deliveries.id, { onDelete: "cascade" }),
  },
  (table) => [uniqueIndex("fow_innings_wicket_uidx").on(table.inningsId, table.wicketNumber)],
);

export const commentaryEvents = pgTable(
  "commentary_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsId: uuid("innings_id").references(() => innings.id, { onDelete: "cascade" }),
    deliveryId: uuid("delivery_id").references(() => deliveries.id, {
      onDelete: "set null",
    }),
    sequenceNumber: integer("sequence_number").notNull(),
    overLabel: text("over_label"),
    text: text("text").notNull(),
    isHighlight: boolean("is_highlight").default(false).notNull(),
    authorType: commentaryAuthorTypeEnum("author_type").default("engine").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("commentary_match_seq_idx").on(table.matchId, table.sequenceNumber),
    index("commentary_delivery_idx").on(table.deliveryId),
  ],
);

export const standings = pgTable(
  "standings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => tournamentGroups.id, {
      onDelete: "set null",
    }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    played: integer("played").default(0).notNull(),
    won: integer("won").default(0).notNull(),
    lost: integer("lost").default(0).notNull(),
    tied: integer("tied").default(0).notNull(),
    noResult: integer("no_result").default(0).notNull(),
    points: integer("points").default(0).notNull(),
    runsFor: integer("runs_for").default(0).notNull(),
    ballsFacedFor: integer("balls_faced_for").default(0).notNull(),
    runsAgainst: integer("runs_against").default(0).notNull(),
    ballsBowledAgainst: integer("balls_bowled_against").default(0).notNull(),
    netRunRate: numeric("net_run_rate", { precision: 8, scale: 4 })
      .default("0.0000")
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("standings_tournament_team_uidx").on(table.tournamentId, table.teamId),
    index("standings_rank_idx").on(table.tournamentId, table.points, table.netRunRate),
  ],
);
