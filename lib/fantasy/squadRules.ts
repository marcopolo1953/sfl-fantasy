/**
 * Squad rules & validation
 * ============================================================================
 *
 * The SINGLE SOURCE OF TRUTH for what makes a fantasy squad legal. Both the UI
 * (live feedback) and any future server path (save handler) call
 * `validateSquad` — there must be exactly one definition of "valid".
 *
 * Rules (decided, fixed):
 *   - 15 players, 100.0-credit budget (sum of PURCHASE prices — see store.ts).
 *   - Max 3 players from any one SFL club (by teamId).
 *   - 11 starters + 4 bench (bench in priority order 1–4).
 *   - One captain and one vice-captain, both among the 11 starters, and ≠.
 *   - NO positions / formations: the league data has no position field.
 *
 * `validateSquad` is PURE: it takes only the squad. Everything it needs
 * (purchase prices for budget, teamId for club limits, roles, captain/vice) is
 * carried on the squad itself, so no player pool is required to validate.
 */

import type { FantasySquad, SquadPick } from "./store";

// ============================================================================
// Constants
// ============================================================================

export const SQUAD_SIZE = 15;
export const STARTER_COUNT = 11;
export const BENCH_COUNT = 4;
export const BUDGET = 100.0;
export const MAX_PER_CLUB = 3;

// ============================================================================
// Positions seam (DEFERRED — do not remove)
// ============================================================================
//
// The league exposes NO position data, so there are no GK/DEF/MID/FWD rules and
// no formations. This flag is the seam to add them later WITHOUT restructuring:
// when positions become available, flip this to true and implement the position
// checks inside `validatePositions` below. Nothing else needs to move.
export const positionsEnabled = false;

/** Placeholder for future position/formation validation. No-op while disabled. */
function validatePositions(_squad: FantasySquad): SquadValidationError[] {
  if (!positionsEnabled) return [];
  // TODO(positions): enforce formation / per-position counts here once the
  // league provides positions. Intentionally empty for now.
  return [];
}

// ============================================================================
// Error model
// ============================================================================

export type SquadErrorCode =
  | "WRONG_COUNT"
  | "WRONG_STARTER_COUNT"
  | "WRONG_BENCH_COUNT"
  | "BAD_BENCH_ORDER"
  | "OVER_BUDGET"
  | "TOO_MANY_FROM_CLUB"
  | "DUPLICATE_PLAYER"
  | "MISSING_CAPTAIN"
  | "MISSING_VICE"
  | "CAPTAIN_NOT_STARTER"
  | "VICE_NOT_STARTER"
  | "CAPTAIN_IS_VICE";

export type SquadValidationError = {
  code: SquadErrorCode;
  message: string;
  meta?: Record<string, unknown>;
};

// ============================================================================
// Identity helper
// ============================================================================

/**
 * The stable key by which the fantasy layer references a pool player.
 * Uses the real league player id when present; otherwise a name-based fallback
 * so the occasional id-less player (real in this data!) is still draftable and
 * never collides with a real id. Never returns an empty string.
 */
export function playerKey(p: {
  playerId?: string | null;
  name?: string | null;
}): string {
  const id = (p.playerId ?? "").toString().trim();
  if (id) return id;
  const name = (p.name ?? "").toString().trim();
  return name ? `anon:${name}` : "anon:unknown";
}

// ============================================================================
// Pure helpers (also handy for the UI)
// ============================================================================

export function startersOf(squad: FantasySquad): SquadPick[] {
  return squad.picks.filter((p) => p.role === "starter");
}

export function benchOf(squad: FantasySquad): SquadPick[] {
  return squad.picks
    .filter((p) => p.role === "bench")
    .sort((a, b) => (a.benchOrder ?? 0) - (b.benchOrder ?? 0));
}

/** Total cost = sum of PURCHASE prices (never recomputed from live stats). */
export function squadCost(squad: FantasySquad): number {
  const sum = squad.picks.reduce(
    (acc, p) => acc + (Number.isFinite(p.purchasePrice) ? p.purchasePrice : 0),
    0,
  );
  // Avoid floating-point fuzz (e.g. 99.30000000001) leaking into the UI.
  return Math.round(sum * 10) / 10;
}

export function budgetRemaining(squad: FantasySquad): number {
  return Math.round((BUDGET - squadCost(squad)) * 10) / 10;
}

/** Count of picks per club id (skips picks with no teamId). */
export function clubCounts(squad: FantasySquad): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of squad.picks) {
    if (!p.teamId) continue;
    counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1);
  }
  return counts;
}

// ============================================================================
// Validation
// ============================================================================

/**
 * Returns every rule the squad currently breaks. Empty array === valid.
 *
 * Reports progressively so the UI can guide the user while building (e.g. it
 * won't nag about a missing captain until the squad is otherwise complete).
 */
export function validateSquad(squad: FantasySquad): SquadValidationError[] {
  const errors: SquadValidationError[] = [];
  const picks = squad.picks;
  const total = picks.length;
  const starters = startersOf(squad);
  const bench = benchOf(squad);
  const starterKeys = new Set(starters.map((p) => p.playerId));

  // --- Duplicates ---
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const p of picks) {
    if (seen.has(p.playerId)) dupes.add(p.playerId);
    seen.add(p.playerId);
  }
  if (dupes.size > 0) {
    errors.push({
      code: "DUPLICATE_PLAYER",
      message: `Duplicate player${dupes.size > 1 ? "s" : ""} in squad.`,
      meta: { playerIds: [...dupes] },
    });
  }

  // --- Size ---
  if (total !== SQUAD_SIZE) {
    errors.push({
      code: "WRONG_COUNT",
      message: `Squad must have ${SQUAD_SIZE} players (currently ${total}).`,
      meta: { total },
    });
  }

  // --- Starter / bench split (only meaningful once the squad is full) ---
  if (total === SQUAD_SIZE) {
    if (starters.length !== STARTER_COUNT) {
      errors.push({
        code: "WRONG_STARTER_COUNT",
        message: `Pick exactly ${STARTER_COUNT} starters (currently ${starters.length}).`,
        meta: { starters: starters.length },
      });
    }
    if (bench.length !== BENCH_COUNT) {
      errors.push({
        code: "WRONG_BENCH_COUNT",
        message: `Bench must have ${BENCH_COUNT} players (currently ${bench.length}).`,
        meta: { bench: bench.length },
      });
    }
  }

  // --- Bench order must be a clean 1..N ordering ---
  if (bench.length > 0) {
    const orders = bench.map((p) => p.benchOrder);
    const expected = bench.map((_, i) => i + 1);
    const ok =
      orders.every((o) => typeof o === "number") &&
      [...orders].sort((a, b) => (a ?? 0) - (b ?? 0)).join(",") ===
        expected.join(",");
    if (!ok) {
      errors.push({
        code: "BAD_BENCH_ORDER",
        message: `Bench priority must be ${expected.join(", ")} with no gaps or ties.`,
      });
    }
  }

  // --- Budget (purchase prices) ---
  const cost = squadCost(squad);
  if (cost > BUDGET) {
    errors.push({
      code: "OVER_BUDGET",
      message: `Over budget by ${(cost - BUDGET).toFixed(1)} (spent ${cost.toFixed(1)} of ${BUDGET.toFixed(1)}).`,
      meta: { cost, budget: BUDGET },
    });
  }

  // --- Max 3 per club ---
  for (const [teamId, count] of clubCounts(squad)) {
    if (count > MAX_PER_CLUB) {
      errors.push({
        code: "TOO_MANY_FROM_CLUB",
        message: `Max ${MAX_PER_CLUB} players from one club — you have ${count} from club ${teamId}.`,
        meta: { teamId, count },
      });
    }
  }

  // --- Captain / vice-captain ---
  const { captainId, viceCaptainId } = squad;

  if (total === SQUAD_SIZE && !captainId) {
    errors.push({ code: "MISSING_CAPTAIN", message: "Choose a captain." });
  }
  if (total === SQUAD_SIZE && !viceCaptainId) {
    errors.push({ code: "MISSING_VICE", message: "Choose a vice-captain." });
  }
  if (captainId && !starterKeys.has(captainId)) {
    errors.push({
      code: "CAPTAIN_NOT_STARTER",
      message: "The captain must be one of your 11 starters.",
    });
  }
  if (viceCaptainId && !starterKeys.has(viceCaptainId)) {
    errors.push({
      code: "VICE_NOT_STARTER",
      message: "The vice-captain must be one of your 11 starters.",
    });
  }
  if (captainId && viceCaptainId && captainId === viceCaptainId) {
    errors.push({
      code: "CAPTAIN_IS_VICE",
      message: "Captain and vice-captain must be different players.",
    });
  }

  // --- Positions (deferred; no-op while positionsEnabled === false) ---
  errors.push(...validatePositions(squad));

  return errors;
}

/** Convenience: true when there are no validation errors. */
export function isSquadValid(squad: FantasySquad): boolean {
  return validateSquad(squad).length === 0;
}
