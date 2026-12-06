import { formatOvers } from "../scoring/engine";
import type { MatchScorecardSnapshot } from "../scoring/service";

export interface MatchInsightPayload {
  headline: string;
  source: "deterministic" | "openai";
  matchSummary: string;
  keyPerformers: Array<{
    playerId: string;
    name: string;
    role: "batting" | "bowling";
    statLine: string;
  }>;
  momentumNotes: string[];
  winContext: string;
}

export function buildDeterministicMatchInsight(
  snapshot: MatchScorecardSnapshot,
): MatchInsightPayload {
  const home = snapshot.teams[snapshot.match.homeTeamId];
  const away = snapshot.teams[snapshot.match.awayTeamId];
  const title = `${home?.shortCode ?? "HOME"} vs ${away?.shortCode ?? "AWAY"}`;

  const topBatters = snapshot.innings
    .flatMap((inn) => inn.battingScorecards)
    .sort((a, b) => b.runs - a.runs || a.ballsFaced - b.ballsFaced)
    .slice(0, 2)
    .map((b) => ({
      playerId: b.playerId,
      name: snapshot.players[b.playerId]?.displayName ?? "Batter",
      role: "batting" as const,
      statLine: `${b.runs} (${b.ballsFaced}b, ${b.fours}x4, ${b.sixes}x6)`,
    }));

  const topBowlers = snapshot.innings
    .flatMap((inn) => inn.bowlingScorecards)
    .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
    .slice(0, 2)
    .map((bw) => ({
      playerId: bw.playerId,
      name: snapshot.players[bw.playerId]?.displayName ?? "Bowler",
      role: "bowling" as const,
      statLine: `${bw.wickets}/${bw.runsConceded} (${formatOvers(
        bw.legalBalls,
        snapshot.rules.ballsPerOver,
      )} ov)`,
    }));

  const momentumNotes: string[] = [];
  for (const inn of snapshot.innings) {
    const team = snapshot.teams[inn.battingTeamId];
    const overs = inn.legalBalls / snapshot.rules.ballsPerOver;
    const runRate = overs > 0 ? (inn.totalRuns / overs).toFixed(2) : "0.00";
    momentumNotes.push(
      `${team?.shortCode ?? `Inn ${inn.inningsNumber}`}: ${inn.totalRuns}/${inn.totalWickets} in ${inn.oversDisplay} overs (RR ${runRate}, extras ${inn.extrasTotal}).`,
    );

    const zoneTotals = new Map<string, number>();
    const nbReasons: string[] = [];
    for (const del of inn.recentDeliveries) {
      if (del.shotZone && del.shotZone !== "Defended / No Shot") {
        zoneTotals.set(del.shotZone, (zoneTotals.get(del.shotZone) ?? 0) + del.runsBatter);
      }
      if (del.extraType === "noball" && del.noBallReason) {
        nbReasons.push(del.noBallReason);
      }
    }
    const topZone = Array.from(zoneTotals.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topZone && topZone[1] > 0) {
      momentumNotes.push(
        `Top scoring zone for ${team?.shortCode ?? `Inn ${inn.inningsNumber}`}: ${topZone[0]} (${topZone[1]} runs in recent deliveries).`,
      );
    }
    if (nbReasons.length > 0) {
      momentumNotes.push(
        `No-ball discipline alert (${team?.shortCode ?? `Inn ${inn.inningsNumber}`}): ${nbReasons.join(", ")}.`,
      );
    }
  }

  let winContext = "Match awaiting first innings momentum.";
  if (snapshot.match.resultSummary) {
    winContext = snapshot.match.resultSummary;
  } else if (snapshot.match.status === "completed" && snapshot.innings.length === 2) {
    const first = snapshot.innings[0]!;
    const second = snapshot.innings[1]!;
    const firstName = snapshot.teams[first.battingTeamId]?.shortCode ?? "Team 1";
    const secondName = snapshot.teams[second.battingTeamId]?.shortCode ?? "Team 2";
    if (second.totalRuns > first.totalRuns) {
      winContext = `${secondName} chased ${first.totalRuns + 1} (${10 - second.totalWickets} wickets in hand) — Match Completed.`;
    } else if (first.totalRuns > second.totalRuns) {
      winContext = `${firstName} defended by ${first.totalRuns - second.totalRuns} run(s) — Match Completed.`;
    } else {
      winContext = "Scores level — Match Tied.";
    }
  } else if (snapshot.innings.length === 2) {
    const chase = snapshot.innings[1]!;
    if (chase.targetRuns) {
      const remainingRuns = Math.max(0, chase.targetRuns - chase.totalRuns);
      const ballsLeft = Math.max(
        0,
        chase.maxOvers * snapshot.rules.ballsPerOver - chase.legalBalls,
      );
      winContext =
        remainingRuns === 0
          ? "Target reached."
          : `Need ${remainingRuns} run(s) from ${ballsLeft} ball(s) with ${Math.max(
              0,
              10 - chase.totalWickets,
            )} wicket(s) remaining.`;
    }
  }

  return {
    headline: `${title} — Match Intelligence Brief`,
    source: "deterministic",
    matchSummary:
      snapshot.match.resultSummary ??
      `${title} (${snapshot.match.status}) at ${snapshot.match.venue}.`,
    keyPerformers: [...topBatters, ...topBowlers],
    momentumNotes,
    winContext,
  };
}

export async function generateMatchInsight(
  snapshot: MatchScorecardSnapshot,
  focusPrompt?: string | null,
): Promise<MatchInsightPayload> {
  const base = buildDeterministicMatchInsight(snapshot);
  if (focusPrompt?.trim()) {
    base.momentumNotes.unshift(`Operator Focus: ${focusPrompt.trim()}`);
  }
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return base;
  }

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a cricket match analyst. Summarize strictly from the provided verified JSON scorecard. Return JSON with keys: headline, matchSummary, winContext, momentumNotes (array of short strings).",
          },
          {
            role: "user",
            content: JSON.stringify({
              operatorQuestion: focusPrompt?.trim() || null,
              match: snapshot.match,
              deterministicSummary: base,
            }),
          },
        ],
      }),
    });

    if (!res.ok) return base;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) return base;

    const parsed = JSON.parse(raw) as Partial<MatchInsightPayload>;
    return {
      headline: parsed.headline || base.headline,
      source: "openai",
      matchSummary: parsed.matchSummary || base.matchSummary,
      keyPerformers: base.keyPerformers,
      momentumNotes:
        Array.isArray(parsed.momentumNotes) && parsed.momentumNotes.length > 0
          ? parsed.momentumNotes
          : base.momentumNotes,
      winContext: parsed.winContext || base.winContext,
    };
  } catch {
    return base;
  }
}
