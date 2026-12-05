import { pgEnum } from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("app_role", [
  "super_admin",
  "tournament_admin",
  "scorer",
  "umpire",
  "match_referee",
  "team_manager",
  "captain",
  "coach_analyst",
  "player",
  "viewer",
]);

export const scopeTypeEnum = pgEnum("role_scope_type", [
  "global",
  "tournament",
  "team",
  "match",
]);

export const tournamentFormatEnum = pgEnum("tournament_format", [
  "T20",
  "ODI",
  "T10",
  "Custom",
]);

export const tournamentStatusEnum = pgEnum("tournament_status", [
  "draft",
  "registration",
  "active",
  "completed",
  "archived",
]);

export const squadRoleEnum = pgEnum("squad_role", [
  "captain",
  "vice_captain",
  "wicketkeeper",
  "player",
]);

export const matchStatusEnum = pgEnum("match_status", [
  "scheduled",
  "toss",
  "live",
  "innings_break",
  "rain_delay",
  "completed",
  "abandoned",
]);

export const tossDecisionEnum = pgEnum("toss_decision", ["bat", "bowl"]);

export const officialRoleEnum = pgEnum("official_role", [
  "umpire_1",
  "umpire_2",
  "tv_umpire",
  "match_referee",
  "primary_scorer",
  "backup_scorer",
]);

export const inningsStatusEnum = pgEnum("innings_status", [
  "not_started",
  "in_progress",
  "completed",
  "declared",
]);

export const extraTypeEnum = pgEnum("extra_type", [
  "none",
  "wide",
  "noball",
  "bye",
  "legbye",
  "penalty",
]);

export const wicketTypeEnum = pgEnum("wicket_type", [
  "none",
  "bowled",
  "caught",
  "lbw",
  "run_out",
  "stumped",
  "hit_wicket",
  "retired_hurt",
  "retired_out",
  "obstructing_field",
  "timed_out",
]);

export const correctionActionEnum = pgEnum("correction_action_type", [
  "undo_soft_delete",
  "edit_delivery",
  "insert_missed_ball",
  "manual_override",
]);

export const commentaryAuthorTypeEnum = pgEnum("commentary_author_type", [
  "engine",
  "commentator",
  "ai",
]);

export const battingStyleEnum = pgEnum("batting_style", [
  "right_hand",
  "left_hand",
]);

export const bowlingStyleEnum = pgEnum("bowling_style", [
  "right_arm_fast",
  "right_arm_medium",
  "right_arm_offspin",
  "right_arm_legspin",
  "left_arm_fast",
  "left_arm_medium",
  "left_arm_orthodox",
  "left_arm_wrist_spin",
  "none",
]);

export const playingRoleEnum = pgEnum("playing_role", [
  "batter",
  "bowler",
  "all_rounder",
  "wicketkeeper_batter",
]);
