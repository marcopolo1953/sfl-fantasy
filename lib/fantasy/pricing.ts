/**
 * Fantasy pricing
 * ============================================================================
 *
 * Derives a player's CREDIT PRICE from their real league performance. There is
 * NO live transfer market — prices are a pure function of stats, so this is the
 * single place that decides what a player costs.
 *
 * Design goals (from the product brief):
 *   - Star performers (e.g. a 17-goal striker) cost meaningfully more than
 *     fringe players.
 *   - Prices land in a usable band (~3.5–13.0) so a 100.0-credit budget for 15
 *     players forces real trade-offs — you cannot afford a team of all stars.
 *   - Messy data is safe: a player with null id, missing stats, or all-zero
 *     stats still gets a valid FLOOR price. Never returns NaN/undefined.
 *
 * The formula lives ONLY here and is intentionally simple + linear so it's easy
 * to tune: adjust the weights/band below and every price updates.
 */

/** The minimal stat shape pricing needs (structural — any player works). */
export type PriceableStats = {
  goals?: number | null;
  assists?: number | null;
  yellowCards?: number | null;
  redCards?: number | null;
};

// ---- Tunables -------------------------------------------------------------

/** Cheapest any player can be (also the price of a zero-stat / unknown player). */
export const PRICE_FLOOR = 3.5;

/** Most expensive any player can be (elite performers clamp to this). */
export const PRICE_CEILING = 13.0;

/**
 * Credits added per unit of each stat. Goals are worth the most; assists less;
 * cards lightly reduce the price (discipline matters, but only a little).
 * Tune these to reshape the market.
 */
export const PRICE_WEIGHTS = {
  perGoal: 0.5,
  perAssist: 0.3,
  perYellowCard: -0.1,
  perRedCard: -0.3,
} as const;

// ---- The formula ----------------------------------------------------------

/**
 * Compute a player's price from their stats. Pure and total: always returns a
 * finite number in [PRICE_FLOOR, PRICE_CEILING], rounded to 0.1.
 *
 * Worked examples (with the defaults above):
 *   - 0 goals / 0 assists           -> 3.5  (floor)
 *   - 5 goals / 2 assists           -> 6.6
 *   - 17 goals / 6 assists / 2 yel  -> 13.0 (clamped ceiling — an elite pick)
 */
export function computePrice(player: PriceableStats): number {
  const goals = nonNegative(player.goals);
  const assists = nonNegative(player.assists);
  const yellowCards = nonNegative(player.yellowCards);
  const redCards = nonNegative(player.redCards);

  const raw =
    PRICE_FLOOR +
    goals * PRICE_WEIGHTS.perGoal +
    assists * PRICE_WEIGHTS.perAssist +
    yellowCards * PRICE_WEIGHTS.perYellowCard +
    redCards * PRICE_WEIGHTS.perRedCard;

  // Clamp into the usable band, then round to one decimal (0.1 granularity).
  const clamped = Math.min(PRICE_CEILING, Math.max(PRICE_FLOOR, raw));
  return Math.round(clamped * 10) / 10;
}

/**
 * Coerce any value (number, numeric string, null, undefined, NaN, negative)
 * into a safe non-negative number. This is what makes pricing robust to the
 * messy league data (null ids, missing/odd stat fields).
 */
function nonNegative(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}
