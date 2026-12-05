export const APP_ROLES = [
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
] as const;

export type AppRole = (typeof APP_ROLES)[number];
export type RoleScopeType = "global" | "tournament" | "team" | "match";

export const PERMISSION_DESCRIPTIONS = {
  "*": "Full platform governance across all scopes",
  "audit.read": "Inspect platform audit logs and correction trails",
  "backup.export": "Trigger manual JSON/SQL backup exports",
  "role.assign": "Grant or revoke scoped role assignments",
  "tournament.manage": "Create and update tournaments, rules, and groups",
  "fixture.manage": "Schedule matches and assign venues",
  "officials.assign": "Assign umpires, match referees, and scorers",
  "match.finalize": "Sign off official match results and award points",
  "standings.recompute": "Force recalculation of tournament points and NRR",
  "scoring.record": "Submit official ball-by-ball delivery events",
  "scoring.undo": "Soft-delete latest ball and trigger atomic replay",
  "scoring.edit": "Correct a recorded delivery with mandatory audit reason",
  "scoring.approve_override": "Approve official umpire/referee scoring overrides",
  "innings.transition": "Start innings, declare, or move to innings break",
  "commentary.post": "Publish manual ball or match commentary notes",
  "match.toss": "Record toss winner and bat/bowl decision",
  "match.verify_xi": "Verify and lock declared Playing XI",
  "match.status_update": "Update live, rain delay, or abandoned match states",
  "match.penalty_runs": "Award penalty runs or over-rate adjustments",
  "match.adjust_target": "Apply DLS or rain-shortened target adjustments",
  "team.manage": "Create or update team metadata and colors",
  "squad.manage": "Register and manage tournament team squads",
  "squad.view": "View team rosters and player availability",
  "media.upload_team": "Upload player photos and team crests to Vercel Blob",
  "match.submit_xi": "Submit Playing XI and batting order hints before toss lock",
  "analytics.read_private": "View detailed wagon wheels, pitch maps, and phase splits",
  "ai.request_team_insight": "Generate read-only AI tactical or match insights",
  "profile.edit_self": "Update claimed player profile details",
  "notifications.manage_self": "Manage personal notification preferences",
  "public.read": "Read public matches, live scores, commentary, and standings",
} as const;

export type PermissionKey = keyof typeof PERMISSION_DESCRIPTIONS;

export const ROLE_PERMISSIONS: Record<AppRole, readonly PermissionKey[]> = {
  super_admin: ["*"],
  tournament_admin: [
    "tournament.manage",
    "fixture.manage",
    "officials.assign",
    "match.finalize",
    "standings.recompute",
    "team.manage",
    "squad.manage",
    "media.upload_team",
    "audit.read",
    "backup.export",
    "role.assign",
    "public.read",
  ],
  scorer: [
    "scoring.record",
    "scoring.undo",
    "scoring.edit",
    "innings.transition",
    "commentary.post",
    "match.toss",
    "squad.view",
    "public.read",
  ],
  umpire: [
    "match.toss",
    "match.verify_xi",
    "match.status_update",
    "scoring.approve_override",
    "squad.view",
    "public.read",
  ],
  match_referee: [
    "match.penalty_runs",
    "match.adjust_target",
    "match.finalize",
    "scoring.approve_override",
    "audit.read",
    "squad.view",
    "public.read",
  ],
  team_manager: [
    "team.manage",
    "squad.manage",
    "squad.view",
    "media.upload_team",
    "match.submit_xi",
    "public.read",
  ],
  captain: [
    "match.submit_xi",
    "squad.view",
    "analytics.read_private",
    "public.read",
  ],
  coach_analyst: [
    "squad.view",
    "analytics.read_private",
    "ai.request_team_insight",
    "public.read",
  ],
  player: [
    "profile.edit_self",
    "notifications.manage_self",
    "squad.view",
    "public.read",
  ],
  viewer: ["public.read"],
};

export function roleHasPermission(role: AppRole, permission: PermissionKey): boolean {
  const grants = ROLE_PERMISSIONS[role];
  return grants.includes("*") || grants.includes(permission);
}
