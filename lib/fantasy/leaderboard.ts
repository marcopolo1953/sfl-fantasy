/**
 * Fantasy leaderboards
 * ============================================================================
 *
 * Ranks users by score. Each row carries THREE metrics:
 *   - squadPoints      — season-total squad score (starters, captain ×2)
 *   - predictionPoints — bonus points from match predictions
 *   - combinedPoints   — squad + predictions (the headline metric)
 *
 * Views: Combined (headline), Squad-only, Predictions-only, and per-SFL-club
 * (the tribal groups). All four use the SAME rows + the same `rankBy`, so they
 * stay coherent. Squad scoring is REUSED from scoring.ts (never reimplemented);
 * prediction points are computed by the caller and passed in.
 *
 * Pure: no I/O. Ties share a rank (1, 2, 2, 4 …). Users with no squad are kept
 * (squadPoints 0, `hasSquad: false`), never dropped.
 */

import { scoreSquad, type StatsByPlayer } from "./scoring";
import type { FantasySquad, FantasyUser } from "./store";

// ============================================================================
// Types
// ============================================================================

export type LeaderboardMetric = "combined" | "squad" | "predictions";

export type LeaderboardRow = {
  userId: string;
  displayName: string;
  sflTeamId?: string;
  sflTeamName?: string;
  hasSquad: boolean;
  squadPoints: number;
  predictionPoints: number;
  combinedPoints: number;
  /** The captain's contribution (doubled points) within the squad score. */
  captainPoints: number;
  /** Assigned by `rankBy` for the chosen metric; 0 until then. */
  rank: number;
};

export type TeamGroup = {
  sflTeamId: string;
  sflTeamName: string;
  rows: LeaderboardRow[];
};

export type SquadLookup =
  | Map<string, FantasySquad | null | undefined>
  | Record<string, FantasySquad | null | undefined>;

export type PointsLookup = Map<string, number> | Record<string, number>;

// ============================================================================
// Build rows (unranked) — all three metrics filled in.
// ============================================================================

export function buildLeaderboardRows(
  users: FantasyUser[],
  squads: SquadLookup,
  statsByPlayerId: StatsByPlayer,
  predictionPointsByUser: PointsLookup,
): LeaderboardRow[] {
  return users.map((u) => {
    const squad = getFrom(squads, u.id);
    const hasSquad = !!squad && squad.picks.length > 0;
    const score = hasSquad ? scoreSquad(squad!, statsByPlayerId) : null;
    const squadPoints = score?.total ?? 0;
    const captainPoints =
      score?.players.find((p) => p.isCaptain && p.counted)?.points ?? 0;
    const predictionPoints = numFrom(predictionPointsByUser, u.id);

    return {
      userId: u.id,
      displayName: u.displayName ?? u.id,
      sflTeamId: u.sflTeamId,
      sflTeamName: u.sflTeamName,
      hasSquad,
      squadPoints,
      predictionPoints,
      combinedPoints: squadPoints + predictionPoints,
      captainPoints,
      rank: 0,
    };
  });
}

// ============================================================================
// Ranking
// ============================================================================

export function metricValue(row: LeaderboardRow, metric: LeaderboardMetric): number {
  if (metric === "squad") return row.squadPoints;
  if (metric === "predictions") return row.predictionPoints;
  return row.combinedPoints;
}

/** Sort by the metric (tie-break by name) and assign tie-aware ranks. */
export function rankBy(
  rows: LeaderboardRow[],
  metric: LeaderboardMetric,
): LeaderboardRow[] {
  const sorted = [...rows].sort(
    (a, b) =>
      metricValue(b, metric) - metricValue(a, metric) ||
      a.displayName.localeCompare(b.displayName),
  );

  let lastValue: number | null = null;
  let lastRank = 0;
  return sorted.map((row, i) => {
    const v = metricValue(row, metric);
    if (lastValue === null || v !== lastValue) {
      lastRank = i + 1; // standard competition ranking
      lastValue = v;
    }
    return { ...row, rank: lastRank };
  });
}

/** Group rows by SFL club (users without a club are omitted). Unranked. */
export function groupRowsByClub(rows: LeaderboardRow[]): TeamGroup[] {
  const buckets = new Map<string, TeamGroup>();
  for (const r of rows) {
    if (!r.sflTeamId) continue;
    const g =
      buckets.get(r.sflTeamId) ??
      ({
        sflTeamId: r.sflTeamId,
        sflTeamName: r.sflTeamName ?? `Team ${r.sflTeamId}`,
        rows: [],
      } satisfies TeamGroup);
    g.rows.push(r);
    buckets.set(r.sflTeamId, g);
  }
  return [...buckets.values()].sort((a, b) => b.rows.length - a.rows.length);
}

// ============================================================================
// Helpers
// ============================================================================

function getFrom(
  squads: SquadLookup,
  userId: string,
): FantasySquad | null | undefined {
  return squads instanceof Map ? squads.get(userId) : squads[userId];
}

function numFrom(points: PointsLookup, userId: string): number {
  const v = points instanceof Map ? points.get(userId) : points[userId];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}
