/**
 * Fantasy scoring engine
 * ============================================================================
 *
 * Converts a player's REAL league performance into fantasy points, applies the
 * captain ×2, and totals a squad's score (starters only — bench doesn't count,
 * like FPL).
 *
 * POSITION-BLIND by design: the league has no position data, so every player
 * scores the same per goal/assist/card. There is deliberately NO
 * position-dependent scoring (no "defenders get more per goal"). This is
 * consistent with the squad rules (see `positionsEnabled` in squadRules).
 *
 * DATA BASIS (confirmed against the live API — see DECISIONS.md):
 *   The only per-player stat source keyed by player id is `player-stats`, which
 *   returns CUMULATIVE SEASON TOTALS (it ignores any matchday param). There is
 *   no per-matchday per-player stat feed keyed by id, and no per-player
 *   appearances/lineup data anywhere. So scoring here operates on cumulative
 *   season totals — a squad's score is the season-to-date total of its starters.
 *   It is "total", not "per-gameweek". (Per-matchday is only reconstructable by
 *   fragile NAME matching of match-events; not done here.)
 *
 * Pure + total: every function returns a finite number; missing/zero/odd stats
 * score 0, never NaN. Stats are keyed by the same `playerKey` used everywhere
 * else, so the id-less player (Tiberiu Neagu) scores correctly.
 */

import type { FantasySquad } from "./store";

// ============================================================================
// Point values — the ONE place to tune scoring.
// ============================================================================

export const SCORING = {
  /** Goal: flat value for every player (position-blind). */
  perGoal: 5,
  /** Assist. */
  perAssist: 3,
  /** Yellow card. */
  perYellowCard: -1,
  /** Red card. */
  perRedCard: -3,
  /**
   * Appearance / featured in a match: +1.
   * DATA NOTE: the API exposes NO per-player appearances field, so we cannot
   * tell how many matches a player featured in. This is therefore applied ONLY
   * when an explicit `appearances` count is supplied on the stat line (it isn't,
   * with the current cumulative feed) — so in practice it contributes 0 today.
   * Kept here so it switches on automatically if appearance data appears later.
   */
  perAppearance: 1,
  /** Captain multiplier. */
  captainMultiplier: 2,
} as const;

// ============================================================================
// Types
// ============================================================================

/** The stat shape scoring understands (structural — any player line works). */
export type ScoreableStats = {
  goals?: number | null;
  assists?: number | null;
  yellowCards?: number | null;
  redCards?: number | null;
  /** Matches featured. Usually absent (no API data) → no appearance points. */
  appearances?: number | null;
};

/** Per-player scoring result, for breakdown display. */
export type PlayerScore = {
  playerId: string;
  stats: ScoreableStats;
  /** Points before the captain multiplier. */
  basePoints: number;
  isCaptain: boolean;
  isViceCaptain: boolean;
  /** 1, or `captainMultiplier` for the (effective) captain. */
  multiplier: number;
  /** basePoints × multiplier. */
  points: number;
  role: "starter" | "bench";
  /** Whether this player's points count toward the squad total (starters only). */
  counted: boolean;
};

export type SquadScore = {
  /** Sum of starters' points (with captain doubled). */
  total: number;
  captainId: string | null;
  viceCaptainId: string | null;
  players: PlayerScore[];
};

/** A lookup from playerKey → that player's stat line. */
export type StatsByPlayer =
  | Map<string, ScoreableStats>
  | Record<string, ScoreableStats>;

// ============================================================================
// Scoring
// ============================================================================

/**
 * Points for a single player's stat line. Pure and total — never NaN.
 */
export function scorePlayerStats(stats: ScoreableStats | null | undefined): number {
  const s = stats ?? {};
  const goals = clean(s.goals);
  const assists = clean(s.assists);
  const yellow = clean(s.yellowCards);
  const red = clean(s.redCards);
  const appearances = clean(s.appearances);

  const points =
    goals * SCORING.perGoal +
    assists * SCORING.perAssist +
    yellow * SCORING.perYellowCard +
    red * SCORING.perRedCard +
    appearances * SCORING.perAppearance;

  return Number.isFinite(points) ? points : 0;
}

/**
 * Total a squad's score from a stats lookup keyed by playerKey.
 *
 * Only the 11 starters count toward the total (bench is computed for display
 * but excluded). The captain's points are doubled.
 *
 * @param opts.featured Vice-captain fallback SEAM. When we can eventually
 *   detect per-period featuring, pass a predicate; if the designated captain
 *   did NOT feature, the vice-captain inherits the ×2. We have no featuring
 *   data yet, so by default the captain always gets the ×2.
 */
export function scoreSquad(
  squad: FantasySquad,
  statsByPlayerId: StatsByPlayer,
  opts: { featured?: (playerId: string) => boolean } = {},
): SquadScore {
  const lookup = (key: string): ScoreableStats =>
    (statsByPlayerId instanceof Map
      ? statsByPlayerId.get(key)
      : statsByPlayerId[key]) ?? {};

  // Determine who actually receives the ×2 (captain, or vice as fallback).
  let effectiveCaptain = squad.captainId;
  if (
    opts.featured &&
    effectiveCaptain &&
    !opts.featured(effectiveCaptain) &&
    squad.viceCaptainId
  ) {
    effectiveCaptain = squad.viceCaptainId;
  }

  const players: PlayerScore[] = squad.picks.map((pick) => {
    const stats = lookup(pick.playerId);
    const basePoints = scorePlayerStats(stats);
    const counted = pick.role === "starter";
    const getsDouble = counted && pick.playerId === effectiveCaptain;
    const multiplier = getsDouble ? SCORING.captainMultiplier : 1;
    return {
      playerId: pick.playerId,
      stats,
      basePoints,
      isCaptain: pick.playerId === squad.captainId,
      isViceCaptain: pick.playerId === squad.viceCaptainId,
      multiplier,
      points: basePoints * multiplier,
      role: pick.role,
      counted,
    };
  });

  const total = players
    .filter((p) => p.counted)
    .reduce((sum, p) => sum + p.points, 0);

  return {
    total,
    captainId: squad.captainId,
    viceCaptainId: squad.viceCaptainId,
    players,
  };
}

// ============================================================================
// Helper
// ============================================================================

/** Coerce any value into a safe non-negative number (messy-data tolerance). */
function clean(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}
