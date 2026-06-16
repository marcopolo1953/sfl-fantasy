/**
 * Fixtures for predictions
 * ============================================================================
 *
 * Loads SFL fixtures (across all matchdays) via the league adapter and
 * classifies each as OPEN (predictable), LOCKED_PENDING (kicked off, no result
 * yet) or SETTLED (has a final result). Only `lib/sfleague` talks to the API.
 *
 * THE PREDICTION CLOCK
 * --------------------
 * A fixture is predictable until its kickoff. "Now" is resolved by
 * `resolvePredictionNow()`:
 *   1. an explicit `asOf` argument (dev/demo convenience), else
 *   2. the `PREDICTION_NOW` env var (staged demo), else
 *   3. the real current time.
 * In production leave both unset → real now governs, and the league's
 * `scheduled` fixtures become predictable automatically. The override exists
 * ONLY because, in the current data window, every real fixture is already
 * played (see DECISIONS.md §11) — it lets us replay a real matchday as
 * "upcoming" and settle it against its real result.
 */

import {
  fetchAvailableMatchdays,
  fetchMatches,
  type ApiResult,
  type Match,
} from "@/lib/sfleague/api";

export type FixtureState = "open" | "locked_pending" | "settled";

export type Fixture = {
  matchId: string;
  matchday: string;
  homeTeam: string;
  awayTeam: string;
  homeTeamId?: string;
  awayTeamId?: string;
  /** ISO kickoff time. */
  kickoff?: string;
  /** Raw league status (e.g. "played", "scheduled"). */
  status?: string;
  /** Final scores, present once played. */
  homeScore?: number;
  awayScore?: number;
  /** True when a final result exists. */
  hasResult: boolean;
};

// ---- The prediction clock -------------------------------------------------

export function resolvePredictionNow(asOf?: string | null): Date {
  const candidate =
    (asOf && asOf.trim()) || process.env.PREDICTION_NOW || null;
  if (candidate) {
    const d = new Date(candidate);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

/** Classify a fixture relative to the current (possibly overridden) time. */
export function fixtureState(f: Fixture, now: Date): FixtureState {
  const kickoff = f.kickoff ? new Date(f.kickoff) : null;
  // Started if kickoff has passed; with no kickoff, fall back to status so we
  // never leave a result-less, deadline-less match wrongly "open".
  const started = kickoff
    ? kickoff.getTime() <= now.getTime()
    : f.status === "played";

  if (!started) return "open";
  return f.hasResult ? "settled" : "locked_pending";
}

/** Convenience: can a user submit/edit a prediction for this fixture now? */
export function isPredictable(f: Fixture, now: Date): boolean {
  return fixtureState(f, now) === "open";
}

// ---- Loading --------------------------------------------------------------

type CacheEntry = { expiresAt: number; fixtures: Fixture[] };
const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * All fixtures for a tournament, across every matchday. Cached briefly.
 * Never throws — returns a typed ApiResult.
 */
export async function getFixtures(
  tournamentId: string | number,
): Promise<ApiResult<Fixture[]>> {
  const key = String(tournamentId);
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return { success: true, data: hit.fixtures, source: `cache:fixtures:${key}` };
  }

  const mds = await fetchAvailableMatchdays(tournamentId);
  if (!mds.success) return mds;

  const perMatchday = await Promise.all(
    mds.data.map((md) => fetchMatches(tournamentId, md.value)),
  );

  const fixtures: Fixture[] = [];
  let anySuccess = false;
  perMatchday.forEach((res, i) => {
    if (!res.success) return;
    anySuccess = true;
    const matchday = mds.data[i].value;
    for (const group of res.data) {
      for (const m of group.matches) fixtures.push(toFixture(m, matchday));
    }
  });

  // If every matchday failed, surface an error rather than an empty board.
  if (!anySuccess && mds.data.length > 0) {
    return {
      success: false,
      error: "unknown",
      message: "Failed to load any fixtures for this tournament.",
      source: `fixtures:${key}`,
    };
  }

  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, fixtures });
  return { success: true, data: fixtures, source: `fixtures:${key}` };
}

/** Fetch a single fixture (authoritative) for server-side lock checks. */
export async function getFixture(
  tournamentId: string | number,
  matchday: string,
  matchId: string,
): Promise<Fixture | null> {
  const res = await fetchMatches(tournamentId, matchday);
  if (!res.success) return null;
  for (const group of res.data) {
    for (const m of group.matches) {
      if (m.id === matchId) return toFixture(m, matchday);
    }
  }
  return null;
}

function toFixture(m: Match, matchday: string): Fixture {
  const hasResult =
    m.status === "played" && m.homeScore != null && m.awayScore != null;
  return {
    matchId: m.id,
    matchday,
    homeTeam: m.homeTeam ?? "TBD",
    awayTeam: m.awayTeam ?? "TBD",
    homeTeamId: m.homeTeamId,
    awayTeamId: m.awayTeamId,
    kickoff: m.startDatetime,
    status: m.status,
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    hasResult,
  };
}
