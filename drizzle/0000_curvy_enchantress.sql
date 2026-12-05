CREATE TYPE "public"."batting_style" AS ENUM('right_hand', 'left_hand');--> statement-breakpoint
CREATE TYPE "public"."bowling_style" AS ENUM('right_arm_fast', 'right_arm_medium', 'right_arm_offspin', 'right_arm_legspin', 'left_arm_fast', 'left_arm_medium', 'left_arm_orthodox', 'left_arm_wrist_spin', 'none');--> statement-breakpoint
CREATE TYPE "public"."commentary_author_type" AS ENUM('engine', 'commentator', 'ai');--> statement-breakpoint
CREATE TYPE "public"."correction_action_type" AS ENUM('undo_soft_delete', 'edit_delivery', 'insert_missed_ball', 'manual_override');--> statement-breakpoint
CREATE TYPE "public"."extra_type" AS ENUM('none', 'wide', 'noball', 'bye', 'legbye', 'penalty');--> statement-breakpoint
CREATE TYPE "public"."innings_status" AS ENUM('not_started', 'in_progress', 'completed', 'declared');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('scheduled', 'toss', 'live', 'innings_break', 'rain_delay', 'completed', 'abandoned');--> statement-breakpoint
CREATE TYPE "public"."official_role" AS ENUM('umpire_1', 'umpire_2', 'tv_umpire', 'match_referee', 'primary_scorer', 'backup_scorer');--> statement-breakpoint
CREATE TYPE "public"."playing_role" AS ENUM('batter', 'bowler', 'all_rounder', 'wicketkeeper_batter');--> statement-breakpoint
CREATE TYPE "public"."app_role" AS ENUM('super_admin', 'tournament_admin', 'scorer', 'umpire', 'match_referee', 'team_manager', 'captain', 'coach_analyst', 'player', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."role_scope_type" AS ENUM('global', 'tournament', 'team', 'match');--> statement-breakpoint
CREATE TYPE "public"."squad_role" AS ENUM('captain', 'vice_captain', 'wicketkeeper', 'player');--> statement-breakpoint
CREATE TYPE "public"."toss_decision" AS ENUM('bat', 'bowl');--> statement-breakpoint
CREATE TYPE "public"."tournament_format" AS ENUM('T20', 'ODI', 'T10', 'Custom');--> statement-breakpoint
CREATE TYPE "public"."tournament_status" AS ENUM('draft', 'registration', 'active', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."wicket_type" AS ENUM('none', 'bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket', 'retired_hurt', 'retired_out', 'obstructing_field', 'timed_out');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"role" "app_role" NOT NULL,
	"permission_key" text NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_permissions_role_permission_key_pk" PRIMARY KEY("role","permission_key")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user_role_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"role" "app_role" NOT NULL,
	"scope_type" "role_scope_type" DEFAULT 'global' NOT NULL,
	"scope_id" uuid,
	"assigned_by" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"phone" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blob_url" text NOT NULL,
	"pathname" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"uploaded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"full_name" text NOT NULL,
	"display_name" text NOT NULL,
	"batting_style" "batting_style" DEFAULT 'right_hand' NOT NULL,
	"bowling_style" "bowling_style" DEFAULT 'none' NOT NULL,
	"playing_role" "playing_role" DEFAULT 'batter' NOT NULL,
	"jersey_number" integer,
	"photo_asset_id" uuid,
	"date_of_birth" date,
	"nationality" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_squad_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tournament_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"squad_role" "squad_role" DEFAULT 'player' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"short_code" text NOT NULL,
	"primary_color" text DEFAULT '#10b981' NOT NULL,
	"secondary_color" text DEFAULT '#0f172a' NOT NULL,
	"logo_asset_id" uuid,
	"captain_user_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_short_code_unique" UNIQUE("short_code")
);
--> statement-breakpoint
CREATE TABLE "tournament_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tournament_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tournament_rules" (
	"tournament_id" uuid PRIMARY KEY NOT NULL,
	"overs_per_innings" integer DEFAULT 20 NOT NULL,
	"max_overs_per_bowler" integer DEFAULT 4 NOT NULL,
	"balls_per_over" integer DEFAULT 6 NOT NULL,
	"wide_runs" integer DEFAULT 1 NOT NULL,
	"noball_runs" integer DEFAULT 1 NOT NULL,
	"free_hit_on_noball" boolean DEFAULT true NOT NULL,
	"super_over_enabled" boolean DEFAULT true NOT NULL,
	"win_points" integer DEFAULT 2 NOT NULL,
	"tie_points" integer DEFAULT 1 NOT NULL,
	"nr_points" integer DEFAULT 1 NOT NULL,
	"powerplay_overs_json" jsonb DEFAULT '[{"label":"Powerplay 1","startOver":1,"endOver":6,"maxFieldersOutsideCircle":2}]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tournament_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tournament_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"group_id" uuid,
	"seed_order" integer,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tournaments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"season" text NOT NULL,
	"format" "tournament_format" DEFAULT 'T20' NOT NULL,
	"status" "tournament_status" DEFAULT 'draft' NOT NULL,
	"description" text,
	"start_date" date,
	"end_date" date,
	"banner_asset_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tournaments_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "match_officials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"official_role" "official_role" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "match_playing_xis" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"batting_order_hint" integer NOT NULL,
	"is_captain" boolean DEFAULT false NOT NULL,
	"is_wicketkeeper" boolean DEFAULT false NOT NULL,
	"is_substitute" boolean DEFAULT false NOT NULL,
	"submitted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tournament_id" uuid NOT NULL,
	"group_id" uuid,
	"match_number" integer NOT NULL,
	"stage_label" text DEFAULT 'League' NOT NULL,
	"home_team_id" uuid NOT NULL,
	"away_team_id" uuid NOT NULL,
	"venue" text NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"status" "match_status" DEFAULT 'scheduled' NOT NULL,
	"toss_winner_team_id" uuid,
	"toss_decision" "toss_decision",
	"winner_team_id" uuid,
	"is_tie" boolean DEFAULT false NOT NULL,
	"is_no_result" boolean DEFAULT false NOT NULL,
	"result_summary" text,
	"current_innings_number" integer DEFAULT 1 NOT NULL,
	"playing_xi_locked" boolean DEFAULT false NOT NULL,
	"lock_version" integer DEFAULT 0 NOT NULL,
	"finalized_by" text,
	"finalized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "batting_scorecards" (
	"innings_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"batting_position" integer NOT NULL,
	"runs" integer DEFAULT 0 NOT NULL,
	"balls_faced" integer DEFAULT 0 NOT NULL,
	"fours" integer DEFAULT 0 NOT NULL,
	"sixes" integer DEFAULT 0 NOT NULL,
	"dots" integer DEFAULT 0 NOT NULL,
	"is_out" boolean DEFAULT false NOT NULL,
	"dismissal_text" text DEFAULT 'not out' NOT NULL,
	"bowler_id" uuid,
	"fielder_id" uuid,
	CONSTRAINT "batting_scorecards_innings_id_player_id_pk" PRIMARY KEY("innings_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "bowling_scorecards" (
	"innings_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"bowling_order" integer NOT NULL,
	"legal_balls" integer DEFAULT 0 NOT NULL,
	"maidens" integer DEFAULT 0 NOT NULL,
	"runs_conceded" integer DEFAULT 0 NOT NULL,
	"wickets" integer DEFAULT 0 NOT NULL,
	"wides" integer DEFAULT 0 NOT NULL,
	"noballs" integer DEFAULT 0 NOT NULL,
	"dots" integer DEFAULT 0 NOT NULL,
	"fours_conceded" integer DEFAULT 0 NOT NULL,
	"sixes_conceded" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "bowling_scorecards_innings_id_player_id_pk" PRIMARY KEY("innings_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "commentary_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"innings_id" uuid,
	"delivery_id" uuid,
	"sequence_number" integer NOT NULL,
	"over_label" text,
	"text" text NOT NULL,
	"is_highlight" boolean DEFAULT false NOT NULL,
	"author_type" "commentary_author_type" DEFAULT 'engine' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"innings_id" uuid NOT NULL,
	"sequence_number" integer NOT NULL,
	"over_number" integer NOT NULL,
	"ball_in_over" integer NOT NULL,
	"legal_ball_number" integer,
	"striker_id" uuid NOT NULL,
	"non_striker_id" uuid NOT NULL,
	"bowler_id" uuid NOT NULL,
	"runs_batter" integer DEFAULT 0 NOT NULL,
	"extra_type" "extra_type" DEFAULT 'none' NOT NULL,
	"runs_extras" integer DEFAULT 0 NOT NULL,
	"total_runs_on_ball" integer DEFAULT 0 NOT NULL,
	"is_legal_delivery" boolean DEFAULT true NOT NULL,
	"is_free_hit" boolean DEFAULT false NOT NULL,
	"is_four" boolean DEFAULT false NOT NULL,
	"is_six" boolean DEFAULT false NOT NULL,
	"is_wicket" boolean DEFAULT false NOT NULL,
	"wicket_type" "wicket_type" DEFAULT 'none' NOT NULL,
	"dismissed_player_id" uuid,
	"fielder_id" uuid,
	"pitch_x" numeric(5, 2),
	"pitch_y" numeric(5, 2),
	"shot_zone" text,
	"idempotency_key" text NOT NULL,
	"client_recorded_at" timestamp with time zone,
	"recorded_by" text,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "delivery_corrections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"innings_id" uuid NOT NULL,
	"target_delivery_id" uuid NOT NULL,
	"action_type" "correction_action_type" NOT NULL,
	"before_snapshot_json" jsonb NOT NULL,
	"after_snapshot_json" jsonb NOT NULL,
	"reason" text NOT NULL,
	"corrected_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fall_of_wickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"innings_id" uuid NOT NULL,
	"wicket_number" integer NOT NULL,
	"score_at_fall" integer NOT NULL,
	"legal_balls_at_fall" integer NOT NULL,
	"dismissed_player_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "innings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"innings_number" integer NOT NULL,
	"batting_team_id" uuid NOT NULL,
	"bowling_team_id" uuid NOT NULL,
	"status" "innings_status" DEFAULT 'not_started' NOT NULL,
	"max_overs" integer DEFAULT 20 NOT NULL,
	"total_runs" integer DEFAULT 0 NOT NULL,
	"total_wickets" integer DEFAULT 0 NOT NULL,
	"legal_balls" integer DEFAULT 0 NOT NULL,
	"extras_total" integer DEFAULT 0 NOT NULL,
	"wides_total" integer DEFAULT 0 NOT NULL,
	"noballs_total" integer DEFAULT 0 NOT NULL,
	"byes_total" integer DEFAULT 0 NOT NULL,
	"legbyes_total" integer DEFAULT 0 NOT NULL,
	"penalties_total" integer DEFAULT 0 NOT NULL,
	"target_runs" integer,
	"striker_id" uuid,
	"non_striker_id" uuid,
	"current_bowler_id" uuid,
	"previous_bowler_id" uuid,
	"is_free_hit_next" boolean DEFAULT false NOT NULL,
	"last_sequence_number" integer DEFAULT 0 NOT NULL,
	"is_super_over" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partnerships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"innings_id" uuid NOT NULL,
	"wicket_number" integer NOT NULL,
	"batter_1_id" uuid NOT NULL,
	"batter_2_id" uuid NOT NULL,
	"runs" integer DEFAULT 0 NOT NULL,
	"balls" integer DEFAULT 0 NOT NULL,
	"batter_1_runs" integer DEFAULT 0 NOT NULL,
	"batter_2_runs" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "standings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tournament_id" uuid NOT NULL,
	"group_id" uuid,
	"team_id" uuid NOT NULL,
	"played" integer DEFAULT 0 NOT NULL,
	"won" integer DEFAULT 0 NOT NULL,
	"lost" integer DEFAULT 0 NOT NULL,
	"tied" integer DEFAULT 0 NOT NULL,
	"no_result" integer DEFAULT 0 NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"runs_for" integer DEFAULT 0 NOT NULL,
	"balls_faced_for" integer DEFAULT 0 NOT NULL,
	"runs_against" integer DEFAULT 0 NOT NULL,
	"balls_bowled_against" integer DEFAULT 0 NOT NULL,
	"net_run_rate" numeric(8, 4) DEFAULT '0.0000' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_insights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"insight_type" text NOT NULL,
	"prompt_version" text NOT NULL,
	"content_json" jsonb NOT NULL,
	"generated_by" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" text,
	"action" text NOT NULL,
	"resource_type" text NOT NULL,
	"resource_id" text,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"match_start" boolean DEFAULT true NOT NULL,
	"wicket_alerts" boolean DEFAULT true NOT NULL,
	"milestones" boolean DEFAULT true NOT NULL,
	"official_updates" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"payload_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_photo_asset_id_media_assets_id_fk" FOREIGN KEY ("photo_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_squad_members" ADD CONSTRAINT "team_squad_members_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_squad_members" ADD CONSTRAINT "team_squad_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_squad_members" ADD CONSTRAINT "team_squad_members_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_logo_asset_id_media_assets_id_fk" FOREIGN KEY ("logo_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_captain_user_id_users_id_fk" FOREIGN KEY ("captain_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_groups" ADD CONSTRAINT "tournament_groups_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_rules" ADD CONSTRAINT "tournament_rules_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_teams" ADD CONSTRAINT "tournament_teams_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_teams" ADD CONSTRAINT "tournament_teams_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournament_teams" ADD CONSTRAINT "tournament_teams_group_id_tournament_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."tournament_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_banner_asset_id_media_assets_id_fk" FOREIGN KEY ("banner_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_officials" ADD CONSTRAINT "match_officials_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_officials" ADD CONSTRAINT "match_officials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_playing_xis" ADD CONSTRAINT "match_playing_xis_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_playing_xis" ADD CONSTRAINT "match_playing_xis_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_playing_xis" ADD CONSTRAINT "match_playing_xis_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_playing_xis" ADD CONSTRAINT "match_playing_xis_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_group_id_tournament_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."tournament_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_home_team_id_teams_id_fk" FOREIGN KEY ("home_team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_away_team_id_teams_id_fk" FOREIGN KEY ("away_team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_toss_winner_team_id_teams_id_fk" FOREIGN KEY ("toss_winner_team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_winner_team_id_teams_id_fk" FOREIGN KEY ("winner_team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_finalized_by_users_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batting_scorecards" ADD CONSTRAINT "batting_scorecards_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batting_scorecards" ADD CONSTRAINT "batting_scorecards_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batting_scorecards" ADD CONSTRAINT "batting_scorecards_bowler_id_players_id_fk" FOREIGN KEY ("bowler_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batting_scorecards" ADD CONSTRAINT "batting_scorecards_fielder_id_players_id_fk" FOREIGN KEY ("fielder_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowling_scorecards" ADD CONSTRAINT "bowling_scorecards_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bowling_scorecards" ADD CONSTRAINT "bowling_scorecards_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commentary_events" ADD CONSTRAINT "commentary_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commentary_events" ADD CONSTRAINT "commentary_events_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commentary_events" ADD CONSTRAINT "commentary_events_delivery_id_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commentary_events" ADD CONSTRAINT "commentary_events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_striker_id_players_id_fk" FOREIGN KEY ("striker_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_non_striker_id_players_id_fk" FOREIGN KEY ("non_striker_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_bowler_id_players_id_fk" FOREIGN KEY ("bowler_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_dismissed_player_id_players_id_fk" FOREIGN KEY ("dismissed_player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_fielder_id_players_id_fk" FOREIGN KEY ("fielder_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_corrections" ADD CONSTRAINT "delivery_corrections_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_corrections" ADD CONSTRAINT "delivery_corrections_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_corrections" ADD CONSTRAINT "delivery_corrections_target_delivery_id_deliveries_id_fk" FOREIGN KEY ("target_delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_corrections" ADD CONSTRAINT "delivery_corrections_corrected_by_users_id_fk" FOREIGN KEY ("corrected_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fall_of_wickets" ADD CONSTRAINT "fall_of_wickets_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fall_of_wickets" ADD CONSTRAINT "fall_of_wickets_dismissed_player_id_players_id_fk" FOREIGN KEY ("dismissed_player_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fall_of_wickets" ADD CONSTRAINT "fall_of_wickets_delivery_id_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."deliveries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_batting_team_id_teams_id_fk" FOREIGN KEY ("batting_team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_bowling_team_id_teams_id_fk" FOREIGN KEY ("bowling_team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_striker_id_players_id_fk" FOREIGN KEY ("striker_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_non_striker_id_players_id_fk" FOREIGN KEY ("non_striker_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_current_bowler_id_players_id_fk" FOREIGN KEY ("current_bowler_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innings" ADD CONSTRAINT "innings_previous_bowler_id_players_id_fk" FOREIGN KEY ("previous_bowler_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partnerships" ADD CONSTRAINT "partnerships_innings_id_innings_id_fk" FOREIGN KEY ("innings_id") REFERENCES "public"."innings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partnerships" ADD CONSTRAINT "partnerships_batter_1_id_players_id_fk" FOREIGN KEY ("batter_1_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partnerships" ADD CONSTRAINT "partnerships_batter_2_id_players_id_fk" FOREIGN KEY ("batter_2_id") REFERENCES "public"."players"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "standings" ADD CONSTRAINT "standings_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "standings" ADD CONSTRAINT "standings_group_id_tournament_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."tournament_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "standings" ADD CONSTRAINT "standings_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_insights" ADD CONSTRAINT "ai_insights_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_insights" ADD CONSTRAINT "ai_insights_generated_by_users_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_provider_account_uidx" ON "accounts" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "role_assignments_user_scope_idx" ON "user_role_assignments" USING btree ("user_id","scope_type","scope_id");--> statement-breakpoint
CREATE UNIQUE INDEX "role_assignments_global_uidx" ON "user_role_assignments" USING btree ("user_id","role","scope_type") WHERE "user_role_assignments"."scope_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "role_assignments_scoped_uidx" ON "user_role_assignments" USING btree ("user_id","role","scope_type","scope_id") WHERE "user_role_assignments"."scope_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "media_assets_entity_idx" ON "media_assets" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "media_assets_uploaded_by_idx" ON "media_assets" USING btree ("uploaded_by");--> statement-breakpoint
CREATE INDEX "players_user_idx" ON "players" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "players_display_name_idx" ON "players" USING btree ("display_name");--> statement-breakpoint
CREATE UNIQUE INDEX "team_squad_members_uidx" ON "team_squad_members" USING btree ("tournament_id","team_id","player_id");--> statement-breakpoint
CREATE INDEX "team_squad_members_player_idx" ON "team_squad_members" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "teams_captain_user_idx" ON "teams" USING btree ("captain_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tournament_groups_name_uidx" ON "tournament_groups" USING btree ("tournament_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "tournament_teams_uidx" ON "tournament_teams" USING btree ("tournament_id","team_id");--> statement-breakpoint
CREATE INDEX "tournament_teams_group_idx" ON "tournament_teams" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "tournaments_status_idx" ON "tournaments" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "match_officials_uidx" ON "match_officials" USING btree ("match_id","user_id","official_role");--> statement-breakpoint
CREATE INDEX "match_officials_user_idx" ON "match_officials" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "match_playing_xis_uidx" ON "match_playing_xis" USING btree ("match_id","team_id","player_id");--> statement-breakpoint
CREATE INDEX "match_playing_xis_match_team_idx" ON "match_playing_xis" USING btree ("match_id","team_id");--> statement-breakpoint
CREATE INDEX "matches_tournament_status_idx" ON "matches" USING btree ("tournament_id","status");--> statement-breakpoint
CREATE INDEX "matches_scheduled_start_idx" ON "matches" USING btree ("scheduled_start");--> statement-breakpoint
CREATE INDEX "batting_scorecards_pos_idx" ON "batting_scorecards" USING btree ("innings_id","batting_position");--> statement-breakpoint
CREATE INDEX "bowling_scorecards_order_idx" ON "bowling_scorecards" USING btree ("innings_id","bowling_order");--> statement-breakpoint
CREATE INDEX "commentary_match_seq_idx" ON "commentary_events" USING btree ("match_id","sequence_number");--> statement-breakpoint
CREATE INDEX "commentary_delivery_idx" ON "commentary_events" USING btree ("delivery_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deliveries_idempotency_uidx" ON "deliveries" USING btree ("innings_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "deliveries_active_seq_uidx" ON "deliveries" USING btree ("innings_id","sequence_number") WHERE "deliveries"."is_deleted" = false;--> statement-breakpoint
CREATE INDEX "deliveries_match_seq_idx" ON "deliveries" USING btree ("match_id","sequence_number");--> statement-breakpoint
CREATE INDEX "delivery_corrections_match_idx" ON "delivery_corrections" USING btree ("match_id","created_at");--> statement-breakpoint
CREATE INDEX "delivery_corrections_target_idx" ON "delivery_corrections" USING btree ("target_delivery_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fow_innings_wicket_uidx" ON "fall_of_wickets" USING btree ("innings_id","wicket_number");--> statement-breakpoint
CREATE UNIQUE INDEX "innings_match_number_uidx" ON "innings" USING btree ("match_id","innings_number");--> statement-breakpoint
CREATE INDEX "innings_match_status_idx" ON "innings" USING btree ("match_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "partnerships_innings_wicket_uidx" ON "partnerships" USING btree ("innings_id","wicket_number");--> statement-breakpoint
CREATE UNIQUE INDEX "standings_tournament_team_uidx" ON "standings" USING btree ("tournament_id","team_id");--> statement-breakpoint
CREATE INDEX "standings_rank_idx" ON "standings" USING btree ("tournament_id","points","net_run_rate");--> statement-breakpoint
CREATE INDEX "ai_insights_match_type_idx" ON "ai_insights" USING btree ("match_id","insight_type");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_resource_idx" ON "audit_logs" USING btree ("resource_type","resource_id");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");