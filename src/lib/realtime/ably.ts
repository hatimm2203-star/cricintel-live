import Ably from "ably";
import type { MatchScorecardSnapshot } from "../scoring/service";

export type MatchRealtimeEventType =
  | "ball_recorded"
  | "score_corrected"
  | "match_state_changed";

export interface MatchRealtimePayload {
  event: MatchRealtimeEventType;
  matchId: string;
  emittedAt: string;
  snapshot: MatchScorecardSnapshot;
}

let _restClient: Ably.Rest | null = null;
let _cachedApiKey: string | null = null;

export function isAblyConfigured(): boolean {
  return Boolean(process.env.ABLY_API_KEY?.trim());
}

export function getAblyRestClient(): Ably.Rest | null {
  const apiKey = process.env.ABLY_API_KEY?.trim();
  if (!apiKey) return null;
  if (!_restClient || _cachedApiKey !== apiKey) {
    _restClient = new Ably.Rest({ key: apiKey });
    _cachedApiKey = apiKey;
  }
  return _restClient;
}

export function getMatchLiveChannelName(matchId: string): string {
  return `match:${matchId}:live`;
}

export function getMatchOpsChannelName(matchId: string): string {
  return `match:${matchId}:ops`;
}

export async function mintMatchTokenRequest(params: {
  matchId: string;
  scope: "live" | "ops";
  clientId: string;
}): Promise<
  | { enabled: false; mode: "polling" }
  | { enabled: true; mode: "ably"; tokenRequest: Ably.TokenRequest; channel: string }
> {
  const client = getAblyRestClient();
  if (!client) {
    return { enabled: false, mode: "polling" };
  }

  const liveChannel = getMatchLiveChannelName(params.matchId);
  const opsChannel = getMatchOpsChannelName(params.matchId);

  const capability: Record<string, Ably.capabilityOp[]> =
    params.scope === "ops"
      ? {
          [liveChannel]: ["subscribe"],
          [opsChannel]: ["subscribe", "presence"],
        }
      : {
          [liveChannel]: ["subscribe"],
        };

  const tokenRequest = await client.auth.createTokenRequest({
    clientId: params.clientId,
    ttl: 60 * 60 * 1000,
    capability: JSON.stringify(capability),
  });

  return {
    enabled: true,
    mode: "ably",
    tokenRequest,
    channel: params.scope === "ops" ? opsChannel : liveChannel,
  };
}

/**
 * Post-commit fan-out publisher.
 * Never throws so Neon PostgreSQL commits remain authoritative even if Ably is degraded or throttled.
 */
export async function publishMatchEvent(
  event: MatchRealtimeEventType,
  snapshot: MatchScorecardSnapshot,
): Promise<{ published: boolean; reason?: string }> {
  const client = getAblyRestClient();
  if (!client) {
    return { published: false, reason: "ABLY_API_KEY not configured" };
  }

  const matchId = snapshot.match.id;
  const payload: MatchRealtimePayload = {
    event,
    matchId,
    emittedAt: new Date().toISOString(),
    snapshot,
  };

  try {
    const channel = client.channels.get(getMatchLiveChannelName(matchId));
    await channel.publish(event, payload);
    return { published: true };
  } catch (err) {
    console.warn(
      "[realtime] Non-blocking Ably publish failed:",
      err instanceof Error ? err.message : "unknown",
    );
    return {
      published: false,
      reason: err instanceof Error ? err.message : "Publish error",
    };
  }
}
