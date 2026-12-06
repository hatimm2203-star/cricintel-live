export type ExtraType = "none" | "wide" | "noball" | "bye" | "legbye" | "penalty";

export type WicketType =
  | "none"
  | "bowled"
  | "caught"
  | "lbw"
  | "run_out"
  | "stumped"
  | "hit_wicket"
  | "retired_hurt"
  | "retired_out"
  | "obstructing_field"
  | "timed_out";

export const SHOT_ZONES = [
  "Third Man",
  "Point",
  "Covers",
  "Long-Off",
  "Straight",
  "Long-On",
  "Deep Mid-Wicket",
  "Square Leg",
  "Fine Leg",
  "Defended / No Shot",
] as const;

export const NO_BALL_REASONS = [
  "Front-foot overstep",
  "Waist-high full toss",
  "Short / bouncer height",
  "Fielding restriction violation",
  "Dangerous / illegal action",
] as const;

export interface CricketRulesConfig {
  oversPerInnings: number;
  maxOversPerBowler: number;
  ballsPerOver: number;
  wideRuns: number;
  noballRuns: number;
  freeHitOnNoball: boolean;
}

export interface DeliveryInput {
  id?: string;
  sequenceNumber: number;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsBatter: number;
  extraType: ExtraType;
  runsExtras: number;
  isFour?: boolean;
  isSix?: boolean;
  isWicket: boolean;
  wicketType: WicketType;
  dismissedPlayerId?: string | null;
  fielderId?: string | null;
  nextBatterId?: string | null;
  pitchX?: number | null;
  pitchY?: number | null;
  shotZone?: string | null;
  noBallReason?: string | null;
}

export interface BattingCardEntry {
  playerId: string;
  battingPosition: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  dots: number;
  isOut: boolean;
  dismissalText: string;
  bowlerId: string | null;
  fielderId: string | null;
}

export interface BowlingCardEntry {
  playerId: string;
  bowlingOrder: number;
  legalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  wides: number;
  noballs: number;
  dots: number;
  foursConceded: number;
  sixesConceded: number;
}

export interface PartnershipEntry {
  wicketNumber: number;
  batter1Id: string;
  batter2Id: string;
  runs: number;
  balls: number;
  batter1Runs: number;
  batter2Runs: number;
  isActive: boolean;
}

export interface FallOfWicketEntry {
  wicketNumber: number;
  scoreAtFall: number;
  legalBallsAtFall: number;
  dismissedPlayerId: string;
  deliveryId: string;
}

export interface ComputedDeliveryMeta {
  sequenceNumber: number;
  overNumber: number;
  ballInOver: number;
  legalBallNumber: number | null;
  overLabel: string;
  isLegalDelivery: boolean;
  isFreeHit: boolean;
  isFour: boolean;
  isSix: boolean;
  totalRunsOnBall: number;
  commentaryText: string;
  isHighlight: boolean;
}

export interface ReplayedInningsState {
  status: "not_started" | "in_progress" | "completed";
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  oversDisplay: string;
  extrasTotal: number;
  widesTotal: number;
  noballsTotal: number;
  byesTotal: number;
  legbyesTotal: number;
  penaltiesTotal: number;
  isFreeHitNext: boolean;
  lastSequenceNumber: number;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  previousBowlerId: string | null;
  battingScorecards: BattingCardEntry[];
  bowlingScorecards: BowlingCardEntry[];
  partnerships: PartnershipEntry[];
  fallOfWickets: FallOfWicketEntry[];
  deliveriesMeta: ComputedDeliveryMeta[];
}

const BOWLER_CREDITED_WICKETS = new Set<WicketType>([
  "bowled",
  "caught",
  "lbw",
  "stumped",
  "hit_wicket",
]);

const NON_DISMISSAL_RETIRE = new Set<WicketType>(["retired_hurt"]);

export function formatOvers(legalBalls: number, ballsPerOver: number): string {
  const completedOvers = Math.floor(legalBalls / ballsPerOver);
  const rem = legalBalls % ballsPerOver;
  return `${completedOvers}.${rem}`;
}

export function isLegalBall(extraType: ExtraType): boolean {
  return extraType !== "wide" && extraType !== "noball" && extraType !== "penalty";
}

export function validateDeliveryAgainstRules(params: {
  input: DeliveryInput;
  rules: CricketRulesConfig;
  isFreeHitActive: boolean;
  currentBowlerLegalBalls: number;
  maxOvers: number;
  currentLegalBalls: number;
  currentWickets: number;
}): string | null {
  const {
    input,
    rules,
    isFreeHitActive,
    currentBowlerLegalBalls,
    maxOvers,
    currentLegalBalls,
    currentWickets,
  } = params;

  if (currentWickets >= 10) {
    return "Innings already all out (10 wickets)";
  }
  if (currentLegalBalls >= maxOvers * rules.ballsPerOver && input.extraType !== "penalty") {
    return "Innings overs quota already completed";
  }
  if (input.strikerId === input.nonStrikerId) {
    return "Striker and non-striker cannot be the same player";
  }
  if (input.runsBatter < 0 || input.runsExtras < 0) {
    return "Runs cannot be negative";
  }

  if (
    (input.extraType === "wide" ||
      input.extraType === "bye" ||
      input.extraType === "legbye" ||
      input.extraType === "penalty") &&
    input.runsBatter > 0
  ) {
    return `Batter runs must be 0 on ${input.extraType} deliveries`;
  }

  if (input.extraType === "wide" && input.runsExtras < rules.wideRuns) {
    return `Wide requires at least ${rules.wideRuns} extra run(s)`;
  }

  if (input.extraType === "noball" && input.runsExtras < rules.noballRuns) {
    return `No-ball requires at least ${rules.noballRuns} extra run(s)`;
  }

  const legal = isLegalBall(input.extraType);
  if (
    legal &&
    currentBowlerLegalBalls >= rules.maxOversPerBowler * rules.ballsPerOver
  ) {
    return `Bowler has reached maximum quota of ${rules.maxOversPerBowler} over(s)`;
  }

  if (input.isWicket) {
    if (input.wicketType === "none") {
      return "Wicket type must be specified when isWicket is true";
    }
    if (isFreeHitActive && BOWLER_CREDITED_WICKETS.has(input.wicketType)) {
      return `Wicket type ${input.wicketType} is not allowed on a free hit`;
    }
    if (input.extraType === "wide" && input.wicketType === "bowled") {
      return "Batter cannot be bowled off a wide";
    }
  }

  return null;
}

function buildDismissalText(input: DeliveryInput): string {
  switch (input.wicketType) {
    case "bowled":
      return "b bowler";
    case "caught":
      return input.fielderId ? "c fielder b bowler" : "c & b bowler";
    case "lbw":
      return "lbw b bowler";
    case "stumped":
      return "st keeper b bowler";
    case "hit_wicket":
      return "hit wicket b bowler";
    case "run_out":
      return "run out";
    case "retired_hurt":
      return "retired hurt";
    case "retired_out":
      return "retired out";
    case "obstructing_field":
      return "obstructing the field";
    case "timed_out":
      return "timed out";
    default:
      return "out";
  }
}

function buildCommentaryText(
  input: DeliveryInput,
  overLabel: string,
  totalRunsOnBall: number,
): { text: string; isHighlight: boolean } {
  const parts: string[] = [`${overLabel}:`];
  const zonePhrase =
    input.shotZone && input.shotZone !== "Defended / No Shot"
      ? ` through ${input.shotZone}`
      : "";
  const nbBasis = input.noBallReason ? ` (${input.noBallReason})` : "";

  if (input.extraType === "wide") {
    parts.push(
      input.runsExtras > 1
        ? `Wide ball plus ${input.runsExtras - 1} run(s) (${totalRunsOnBall} extras).`
        : "Wide ball signaled (1 extra).",
    );
  } else if (input.extraType === "noball") {
    parts.push(
      input.runsBatter >= 6
        ? `No-ball${nbBasis} and hammered${zonePhrase} for SIX (${totalRunsOnBall} runs)! Free hit next.`
        : input.runsBatter >= 4
          ? `No-ball${nbBasis} and cracked${zonePhrase} for FOUR (${totalRunsOnBall} runs)! Free hit next.`
          : input.runsBatter > 0
            ? `No-ball${nbBasis}${zonePhrase} for ${totalRunsOnBall} total runs. Free hit next.`
            : `No-ball${nbBasis} (${totalRunsOnBall} total runs). Free hit next.`,
    );
  } else if (input.extraType === "bye") {
    parts.push(`${input.runsExtras} bye(s)${zonePhrase}.`);
  } else if (input.extraType === "legbye") {
    parts.push(`${input.runsExtras} leg bye(s)${zonePhrase}.`);
  } else if (input.extraType === "penalty") {
    parts.push(`${input.runsExtras} penalty runs awarded.`);
  } else if (input.runsBatter === 6) {
    parts.push(`SIX! Launched clean${zonePhrase || " over the boundary"}.`);
  } else if (input.runsBatter === 4) {
    parts.push(`FOUR! Timed cleanly${zonePhrase || " to the rope"}.`);
  } else if (input.runsBatter === 0 && !input.isWicket) {
    parts.push(
      input.shotZone && input.shotZone !== "Defended / No Shot"
        ? `Dot ball pushed toward ${input.shotZone}, no run.`
        : "Dot ball, tight line and length.",
    );
  } else if (!input.isWicket) {
    parts.push(
      `${input.runsBatter} run${input.runsBatter === 1 ? "" : "s"} scored${zonePhrase}.`,
    );
  }

  if (input.isWicket) {
    parts.push(`WICKET (${input.wicketType.replace(/_/g, " ")})!`);
  }

  return {
    text: parts.join(" "),
    isHighlight: input.isWicket || input.runsBatter >= 4 || totalRunsOnBall >= 4,
  };
}

export function replayInnings(params: {
  rules: CricketRulesConfig;
  maxOvers: number;
  targetRuns: number | null;
  deliveries: readonly DeliveryInput[];
  initialStrikerId?: string | null;
  initialNonStrikerId?: string | null;
  initialBowlerId?: string | null;
}): ReplayedInningsState {
  const { rules, maxOvers, targetRuns, deliveries } = params;
  const sorted = [...deliveries].sort((a, b) => a.sequenceNumber - b.sequenceNumber);

  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  let extrasTotal = 0;
  let widesTotal = 0;
  let noballsTotal = 0;
  let byesTotal = 0;
  let legbyesTotal = 0;
  let penaltiesTotal = 0;
  let isFreeHitNext = false;

  let strikerId: string | null = params.initialStrikerId ?? sorted[0]?.strikerId ?? null;
  let nonStrikerId: string | null = params.initialNonStrikerId ?? sorted[0]?.nonStrikerId ?? null;
  let currentBowlerId: string | null = params.initialBowlerId ?? sorted[0]?.bowlerId ?? null;
  let previousBowlerId: string | null = null;

  const battingOrder: string[] = [];
  const battingMap = new Map<string, BattingCardEntry>();
  const ensureBatter = (playerId: string): BattingCardEntry => {
    let entry = battingMap.get(playerId);
    if (!entry) {
      battingOrder.push(playerId);
      entry = {
        playerId,
        battingPosition: battingOrder.length,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        dots: 0,
        isOut: false,
        dismissalText: "not out",
        bowlerId: null,
        fielderId: null,
      };
      battingMap.set(playerId, entry);
    }
    return entry;
  };

  if (strikerId) ensureBatter(strikerId);
  if (nonStrikerId) ensureBatter(nonStrikerId);

  const bowlingOrder: string[] = [];
  const bowlingMap = new Map<string, BowlingCardEntry>();
  const ensureBowler = (playerId: string): BowlingCardEntry => {
    let entry = bowlingMap.get(playerId);
    if (!entry) {
      bowlingOrder.push(playerId);
      entry = {
        playerId,
        bowlingOrder: bowlingOrder.length,
        legalBalls: 0,
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noballs: 0,
        dots: 0,
        foursConceded: 0,
        sixesConceded: 0,
      };
      bowlingMap.set(playerId, entry);
    }
    return entry;
  };

  // Track current over bowler-conceded runs & legal ball count for maiden calculation
  const overTracker = new Map<string, { legalBalls: number; concededRuns: number }>();

  const partnerships: PartnershipEntry[] = [];
  const fallOfWickets: FallOfWicketEntry[] = [];
  const deliveriesMeta: ComputedDeliveryMeta[] = [];

  let activePartnership: PartnershipEntry | null =
    strikerId && nonStrikerId
      ? {
          wicketNumber: 1,
          batter1Id: strikerId,
          batter2Id: nonStrikerId,
          runs: 0,
          balls: 0,
          batter1Runs: 0,
          batter2Runs: 0,
          isActive: true,
        }
      : null;

  for (const ball of sorted) {
    const batter = ensureBatter(ball.strikerId);
    ensureBatter(ball.nonStrikerId);
    const bowler = ensureBowler(ball.bowlerId);

    if (
      !activePartnership ||
      !activePartnership.isActive ||
      (activePartnership.batter1Id !== ball.strikerId &&
        activePartnership.batter2Id !== ball.strikerId) ||
      (activePartnership.batter1Id !== ball.nonStrikerId &&
        activePartnership.batter2Id !== ball.nonStrikerId)
    ) {
      if (activePartnership && activePartnership.isActive) {
        activePartnership.isActive = false;
      }
      activePartnership = {
        wicketNumber: totalWickets + 1,
        batter1Id: ball.strikerId,
        batter2Id: ball.nonStrikerId,
        runs: 0,
        balls: 0,
        batter1Runs: 0,
        batter2Runs: 0,
        isActive: true,
      };
      partnerships.push(activePartnership);
    } else if (partnerships.length === 0) {
      partnerships.push(activePartnership);
    }

    const legal = isLegalBall(ball.extraType);
    const wasFreeHit = isFreeHitNext;
    const totalRunsOnBall = ball.runsBatter + ball.runsExtras;

    const overNumber = Math.floor(legalBalls / rules.ballsPerOver) + 1;
    const ballInOver = (legalBalls % rules.ballsPerOver) + (legal ? 1 : 0);
    const overLabel = `${overNumber - 1}.${legal ? ballInOver : (legalBalls % rules.ballsPerOver) + 1}`;

    totalRuns += totalRunsOnBall;
    extrasTotal += ball.runsExtras;

    if (ball.extraType === "wide") widesTotal += ball.runsExtras;
    if (ball.extraType === "noball") noballsTotal += ball.runsExtras;
    if (ball.extraType === "bye") byesTotal += ball.runsExtras;
    if (ball.extraType === "legbye") legbyesTotal += ball.runsExtras;
    if (ball.extraType === "penalty") penaltiesTotal += ball.runsExtras;

    // Batter stats: wides & penalties do NOT count as balls faced
    if (ball.extraType !== "wide" && ball.extraType !== "penalty") {
      batter.ballsFaced += 1;
      if (ball.runsBatter === 0 && ball.extraType === "none") {
        batter.dots += 1;
      }
    }
    batter.runs += ball.runsBatter;
    const isFour = Boolean(ball.isFour || (ball.runsBatter === 4 && ball.extraType !== "bye" && ball.extraType !== "legbye"));
    const isSix = Boolean(ball.isSix || (ball.runsBatter === 6 && ball.extraType !== "bye" && ball.extraType !== "legbye"));
    if (isFour) batter.fours += 1;
    if (isSix) batter.sixes += 1;

    // Bowler stats: byes, legbyes, penalties are NOT charged against bowler runs
    let bowlerConcededOnBall = ball.runsBatter;
    if (ball.extraType === "wide") {
      bowlerConcededOnBall += ball.runsExtras;
      bowler.wides += 1;
    } else if (ball.extraType === "noball") {
      bowlerConcededOnBall += rules.noballRuns;
      bowler.noballs += 1;
    }
    bowler.runsConceded += bowlerConcededOnBall;
    if (isFour) bowler.foursConceded += 1;
    if (isSix) bowler.sixesConceded += 1;
    if (legal && ball.runsBatter === 0 && ball.extraType === "none") {
      bowler.dots += 1;
    }

    if (legal) {
      legalBalls += 1;
      bowler.legalBalls += 1;
    }

    // Over maiden tracking
    const overKey = `${overNumber}:${ball.bowlerId}`;
    const overStat = overTracker.get(overKey) ?? { legalBalls: 0, concededRuns: 0 };
    if (legal) overStat.legalBalls += 1;
    overStat.concededRuns += bowlerConcededOnBall;
    overTracker.set(overKey, overStat);
    if (
      legal &&
      overStat.legalBalls === rules.ballsPerOver &&
      overStat.concededRuns === 0 &&
      legalBalls % rules.ballsPerOver === 0
    ) {
      bowler.maidens += 1;
    }

    // Partnership update (exclude penalty runs from partnership ball/run totals)
    if (ball.extraType !== "penalty") {
      activePartnership.runs += totalRunsOnBall;
      if (ball.extraType !== "wide") {
        activePartnership.balls += 1;
      }
      if (activePartnership.batter1Id === ball.strikerId) {
        activePartnership.batter1Runs += ball.runsBatter;
      } else if (activePartnership.batter2Id === ball.strikerId) {
        activePartnership.batter2Runs += ball.runsBatter;
      }
    }

    // Strike rotation before wicket & over-end swap
    let nextStriker = ball.strikerId;
    let nextNonStriker = ball.nonStrikerId;

    let runningCrossings = 0;
    if (ball.extraType === "none") {
      runningCrossings = ball.runsBatter;
    } else if (ball.extraType === "wide") {
      runningCrossings = Math.max(0, ball.runsExtras - rules.wideRuns);
    } else if (ball.extraType === "noball") {
      runningCrossings = ball.runsBatter + Math.max(0, ball.runsExtras - rules.noballRuns);
    } else if (ball.extraType === "bye" || ball.extraType === "legbye") {
      runningCrossings = ball.runsExtras;
    }
    if (runningCrossings % 2 === 1) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }

    // Handle wicket
    if (ball.isWicket) {
      const dismissedId = ball.dismissedPlayerId ?? ball.strikerId;
      const dismissedEntry = ensureBatter(dismissedId);
      dismissedEntry.dismissalText = buildDismissalText(ball);

      if (!NON_DISMISSAL_RETIRE.has(ball.wicketType)) {
        dismissedEntry.isOut = true;
        totalWickets += 1;

        if (BOWLER_CREDITED_WICKETS.has(ball.wicketType)) {
          bowler.wickets += 1;
          dismissedEntry.bowlerId = ball.bowlerId;
          dismissedEntry.fielderId = ball.fielderId ?? null;
        }

        fallOfWickets.push({
          wicketNumber: totalWickets,
          scoreAtFall: totalRuns,
          legalBallsAtFall: legalBalls,
          dismissedPlayerId: dismissedId,
          deliveryId: ball.id ?? `seq-${ball.sequenceNumber}`,
        });
      }

      activePartnership.isActive = false;

      if (totalWickets < 10) {
        if (ball.nextBatterId) {
          ensureBatter(ball.nextBatterId);
          if (dismissedId === nextStriker) {
            nextStriker = ball.nextBatterId;
          } else {
            nextNonStriker = ball.nextBatterId;
          }
        } else {
          if (dismissedId === nextStriker) {
            nextStriker = "";
          } else {
            nextNonStriker = "";
          }
        }
      }
    }

    // End of over swap
    const overCompleted = legal && legalBalls % rules.ballsPerOver === 0;
    if (overCompleted) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      previousBowlerId = ball.bowlerId;
      currentBowlerId = null;
    } else {
      currentBowlerId = ball.bowlerId;
    }

    strikerId = nextStriker || null;
    nonStrikerId = nextNonStriker || null;

    // Free hit carries forward on no-ball; resets on legal delivery or non-noball wicket?
    // Under ICC rules, only a no-ball triggers free hit next; wides keep free hit active!
    if (ball.extraType === "noball" && rules.freeHitOnNoball) {
      isFreeHitNext = true;
    } else if (ball.extraType !== "wide" && ball.extraType !== "penalty") {
      isFreeHitNext = false;
    }

    const comm = buildCommentaryText(ball, overLabel, totalRunsOnBall);
    deliveriesMeta.push({
      sequenceNumber: ball.sequenceNumber,
      overNumber,
      ballInOver: legal ? ((legalBalls - 1) % rules.ballsPerOver) + 1 : (legalBalls % rules.ballsPerOver) + 1,
      legalBallNumber: legal ? legalBalls : null,
      overLabel,
      isLegalDelivery: legal,
      isFreeHit: wasFreeHit,
      isFour,
      isSix,
      totalRunsOnBall,
      commentaryText: comm.text,
      isHighlight: comm.isHighlight,
    });
  }

  const inningsAllOut = totalWickets >= 10;
  const oversCompleted = legalBalls >= maxOvers * rules.ballsPerOver;
  const targetChased = targetRuns !== null && totalRuns >= targetRuns;

  const status: ReplayedInningsState["status"] =
    inningsAllOut || oversCompleted || targetChased
      ? "completed"
      : sorted.length > 0 || (strikerId && nonStrikerId)
        ? "in_progress"
        : "not_started";

  return {
    status,
    totalRuns,
    totalWickets,
    legalBalls,
    oversDisplay: formatOvers(legalBalls, rules.ballsPerOver),
    extrasTotal,
    widesTotal,
    noballsTotal,
    byesTotal,
    legbyesTotal,
    penaltiesTotal,
    isFreeHitNext,
    lastSequenceNumber: sorted[sorted.length - 1]?.sequenceNumber ?? 0,
    strikerId,
    nonStrikerId,
    currentBowlerId,
    previousBowlerId,
    battingScorecards: battingOrder.map((id) => battingMap.get(id)!),
    bowlingScorecards: bowlingOrder.map((id) => bowlingMap.get(id)!),
    partnerships,
    fallOfWickets,
    deliveriesMeta,
  };
}
