/**
 * Prediction scoring
 * ============================================================================
 *
 * Users predict scorelines for real SFL fixtures and earn BONUS points on top
 * of their season-total squad score.
 *
 * Scheme (all values in the one tunable block below):
 *   - Correct outcome (home win / draw / away win): +3
 *   - Exact score (also a correct outcome):          +5 total (+2 on top)
 *   - Wrong outcome:                                  0
 *
 * Pure + total: `scorePrediction` never throws and never returns NaN. A match
 * with no actual result yet is "pending" and scores 0 until it settles.
 */

// ---- Tunables -------------------------------------------------------------

export const PREDICTION_SCORING = {
  /** Points for getting the result (1/X/2) right. */
  correctOutcome: 3,
  /** EXTRA points (on top of the outcome) for nailing the exact scoreline. */
  exactScoreBonus: 2,
} as const;

/** Exact-score predictions are worth this in total (outcome + bonus). */
export const EXACT_SCORE_TOTAL =
  PREDICTION_SCORING.correctOutcome + PREDICTION_SCORING.exactScoreBonus;

// ---- Types ----------------------------------------------------------------

export type Scoreline = { homeScore: number; awayScore: number };
export type Outcome = "home" | "draw" | "away";

export type PredictionScore = {
  points: number;
  /** "pending" until the match has a real result; "settled" once scored. */
  status: "pending" | "settled";
  correctOutcome: boolean;
  exactScore: boolean;
};

// ---- Core -----------------------------------------------------------------

export function outcomeOf(s: Scoreline): Outcome {
  if (s.homeScore > s.awayScore) return "home";
  if (s.homeScore < s.awayScore) return "away";
  return "draw";
}

/**
 * Score a single prediction against the actual result.
 * @param actual the real scoreline, or null/undefined if not played yet.
 */
export function scorePrediction(
  prediction: Partial<Scoreline> | null | undefined,
  actual: Partial<Scoreline> | null | undefined,
): PredictionScore {
  const pred = cleanScoreline(prediction);
  const real = cleanScoreline(actual);

  // No result yet → pending, no points.
  if (!real) {
    return { points: 0, status: "pending", correctOutcome: false, exactScore: false };
  }
  // No prediction → settled but 0.
  if (!pred) {
    return { points: 0, status: "settled", correctOutcome: false, exactScore: false };
  }

  const exact =
    pred.homeScore === real.homeScore && pred.awayScore === real.awayScore;
  const correct = outcomeOf(pred) === outcomeOf(real);

  let points = 0;
  if (exact) points = EXACT_SCORE_TOTAL;
  else if (correct) points = PREDICTION_SCORING.correctOutcome;

  return { points, status: "settled", correctOutcome: correct, exactScore: exact };
}

/**
 * Sum a user's prediction points across their predictions, given a lookup of
 * actual results by matchId (null = not settled yet → contributes 0).
 */
export function sumPredictionPoints(
  predictions: { matchId: string; homeScore?: number; awayScore?: number }[],
  resultsByMatch: Map<string, Scoreline | null>,
): number {
  let total = 0;
  for (const p of predictions) {
    const actual = resultsByMatch.get(p.matchId) ?? null;
    total += scorePrediction(
      { homeScore: p.homeScore, awayScore: p.awayScore },
      actual,
    ).points;
  }
  return total;
}

// ---- Helpers --------------------------------------------------------------

/** Coerce a possibly-partial/messy scoreline into clean non-negative ints, or null. */
function cleanScoreline(s: Partial<Scoreline> | null | undefined): Scoreline | null {
  if (!s) return null;
  const h = toInt(s.homeScore);
  const a = toInt(s.awayScore);
  if (h === null || a === null) return null;
  return { homeScore: h, awayScore: a };
}

function toInt(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}
