export interface CompletedMatchForStandings {
  homeTeamId: string;
  awayTeamId: string;
  winnerTeamId: string | null;
  isTie: boolean;
  isNoResult: boolean;
  ballsPerOver: number;
  innings: Array<{
    battingTeamId: string;
    bowlingTeamId: string;
    totalRuns: number;
    totalWickets: number;
    legalBalls: number;
    maxOvers: number;
    isSuperOver: boolean;
  }>;
}

export interface StandingsRowComputed {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  runsFor: number;
  ballsFacedFor: number;
  runsAgainst: number;
  ballsBowledAgainst: number;
  netRunRate: string;
}

export function computeNetRunRate(params: {
  runsFor: number;
  ballsFacedFor: number;
  runsAgainst: number;
  ballsBowledAgainst: number;
  ballsPerOver: number;
}): string {
  const { runsFor, ballsFacedFor, runsAgainst, ballsBowledAgainst, ballsPerOver } = params;
  const oversFor = ballsFacedFor > 0 ? ballsFacedFor / ballsPerOver : 0;
  const oversAgainst = ballsBowledAgainst > 0 ? ballsBowledAgainst / ballsPerOver : 0;

  const runRateFor = oversFor > 0 ? runsFor / oversFor : 0;
  const runRateAgainst = oversAgainst > 0 ? runsAgainst / oversAgainst : 0;
  const nrr = runRateFor - runRateAgainst;

  return nrr.toFixed(4);
}

export function computeTournamentStandings(params: {
  teamIds: readonly string[];
  completedMatches: readonly CompletedMatchForStandings[];
  winPoints: number;
  tiePoints: number;
  nrPoints: number;
  ballsPerOver: number;
}): StandingsRowComputed[] {
  const map = new Map<string, StandingsRowComputed>();
  for (const teamId of params.teamIds) {
    map.set(teamId, {
      teamId,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      noResult: 0,
      points: 0,
      runsFor: 0,
      ballsFacedFor: 0,
      runsAgainst: 0,
      ballsBowledAgainst: 0,
      netRunRate: "0.0000",
    });
  }

  for (const match of params.completedMatches) {
    const home = map.get(match.homeTeamId);
    const away = map.get(match.awayTeamId);
    if (!home || !away) continue;

    home.played += 1;
    away.played += 1;

    if (match.isNoResult) {
      home.noResult += 1;
      away.noResult += 1;
      home.points += params.nrPoints;
      away.points += params.nrPoints;
      continue;
    }

    if (match.isTie) {
      home.tied += 1;
      away.tied += 1;
      home.points += params.tiePoints;
      away.points += params.tiePoints;
    } else if (match.winnerTeamId === match.homeTeamId) {
      home.won += 1;
      away.lost += 1;
      home.points += params.winPoints;
    } else if (match.winnerTeamId === match.awayTeamId) {
      away.won += 1;
      home.lost += 1;
      away.points += params.winPoints;
    }

    // Standard ICC NRR uses main innings (never super overs)
    for (const inn of match.innings) {
      if (inn.isSuperOver) continue;
      const batting = map.get(inn.battingTeamId);
      const bowling = map.get(inn.bowlingTeamId);
      if (!batting || !bowling) continue;

      // All-out teams are charged full maxOvers quota in NRR denominator
      const effectiveBalls =
        inn.totalWickets >= 10
          ? inn.maxOvers * match.ballsPerOver
          : inn.legalBalls;

      batting.runsFor += inn.totalRuns;
      batting.ballsFacedFor += effectiveBalls;
      bowling.runsAgainst += inn.totalRuns;
      bowling.ballsBowledAgainst += effectiveBalls;
    }
  }

  for (const row of map.values()) {
    row.netRunRate = computeNetRunRate({
      runsFor: row.runsFor,
      ballsFacedFor: row.ballsFacedFor,
      runsAgainst: row.runsAgainst,
      ballsBowledAgainst: row.ballsBowledAgainst,
      ballsPerOver: params.ballsPerOver,
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.won !== a.won) return b.won - a.won;
    return Number(b.netRunRate) - Number(a.netRunRate);
  });
}
