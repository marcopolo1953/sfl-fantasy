/**
 * Fantasy player pool
 * ============================================================================
 *
 * Assembles the COMPLETE set of players for a tournament from the league API
 * (the read-only source of truth) and normalizes them into the fantasy layer's
 * own `FantasyPlayer` shape.
 *
 * The league's `player-stats` endpoint is paginated and caps `page_size` at
 * 100, so a tournament with ~261 players is ~3 pages. We:
 *   1. fetch page 1 to learn `total_pages`,
 *   2. fetch the remaining pages in parallel (with a concurrency cap),
 *   3. fail loudly if ANY page errors — we never silently drop players,
 *   4. cache the assembled pool in memory for a short TTL.
 *
 * Like the API adapter, every function returns a typed `ApiResult<T>` and never
 * throws to the caller.
 *
 * NOTE: this module only talks to the league through `lib/sfleague` — it never
 * hits the external API directly.
 */

import {
  fetchPlayerStats,
  type ApiResult,
  type PlayerStats,
} from "@/lib/sfleague/api";

// ============================================================================
// Types
// ============================================================================

/** A player as the fantasy game sees them (normalized league stats). */
export type FantasyPlayer = {
  playerId: string;
  name: string;
  teamId?: string;
  teamName?: string;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
};

/** A distinct SFL club, derived from the player pool. */
export type TeamRef = {
  teamId: string;
  teamName: string;
  /** How many players in the pool belong to this club. */
  playerCount: number;
};

/** The full pool for a tournament, plus a little provenance metadata. */
export type FantasyPlayerPool = {
  tournamentId: string;
  players: FantasyPlayer[];
  /** Total the API reported (used to sanity-check completeness). */
  total: number;
  /** Number of pages fetched to assemble the pool. */
  pagesFetched: number;
  /** Whether this result came from the in-memory cache. */
  cached: boolean;
};

// ============================================================================
// Tuning
// ============================================================================

/** Largest page the league API accepts (validated: >100 yields HTTP 422). */
const MAX_PAGE_SIZE = 100;

/** Max pages to request concurrently — polite to the upstream, still fast. */
const MAX_CONCURRENCY = 6;

/** How long an assembled pool stays fresh in memory. */
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ============================================================================
// In-memory cache (DEV-friendly, simple on purpose)
// ============================================================================
//
// A plain module-level Map keyed by tournamentId. This lives in the server
// process, so it's shared across requests but reset on restart/redeploy — which
// is exactly what we want for a short read-through cache of public data.
//
// We also memoize the in-flight Promise so two near-simultaneous loads of the
// same tournament don't both fetch every page (a "cache stampede").

type CacheEntry = {
  expiresAt: number;
  pool: FantasyPlayerPool;
};

const poolCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<ApiResult<FantasyPlayerPool>>>();

/** Clear the cache (handy for tests / manual refresh). */
export function clearPlayerPoolCache(): void {
  poolCache.clear();
  inFlight.clear();
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Returns the complete, normalized player pool for a tournament.
 *
 * Served from cache when fresh; otherwise assembled from all pages of the
 * league API. Never throws — returns a typed `ApiResult`.
 */
export async function getPlayerPool(
  tournamentId: string | number,
  opts: { sortBy?: string; force?: boolean } = {},
): Promise<ApiResult<FantasyPlayerPool>> {
  const key = String(tournamentId);

  // 1) Fresh cache hit.
  if (!opts.force) {
    const hit = poolCache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      return {
        success: true,
        data: { ...hit.pool, cached: true },
        source: `cache:player-pool:${key}`,
      };
    }
  }

  // 2) De-dupe concurrent assembly of the same tournament.
  const pending = inFlight.get(key);
  if (pending && !opts.force) return pending;

  const work = assemblePool(key, opts.sortBy ?? "overall");
  inFlight.set(key, work);
  try {
    return await work;
  } finally {
    inFlight.delete(key);
  }
}

// ============================================================================
// Internals
// ============================================================================

async function assemblePool(
  tournamentId: string,
  sortBy: string,
): Promise<ApiResult<FantasyPlayerPool>> {
  // --- Page 1: also tells us how many pages there are. ---
  const first = await fetchPlayerStats(tournamentId, 1, MAX_PAGE_SIZE, sortBy);
  if (!first.success) return first; // propagate the typed error verbatim

  const total = first.data.total ?? first.data.items.length;
  const totalPages =
    first.data.totalPages ??
    Math.max(1, Math.ceil(total / MAX_PAGE_SIZE)) ??
    1;

  // Collect pages in order; index 0 is page 1.
  const pages: PlayerStats[][] = new Array(totalPages);
  pages[0] = first.data.items;

  // --- Remaining pages: fetch in parallel with a concurrency cap. ---
  if (totalPages > 1) {
    const remaining = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const result = await fetchPagesConcurrently(
      tournamentId,
      remaining,
      sortBy,
      pages,
    );
    // If any page failed, surface that error — never return a partial pool.
    if (result) return result;
  }

  // --- Assemble + normalize. ---
  const players: FantasyPlayer[] = pages
    .flat()
    .map(normalizePlayer)
    // Defensive de-dupe in case pagination overlaps at the boundaries.
    .filter(dedupeById());

  const pool: FantasyPlayerPool = {
    tournamentId,
    players,
    total,
    pagesFetched: totalPages,
    cached: false,
  };

  poolCache.set(tournamentId, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    pool,
  });

  return {
    success: true,
    data: pool,
    source: `player-pool:${tournamentId} (${totalPages} pages)`,
  };
}

/**
 * Fetches the given page numbers into `pages` (0-based slot = pageNo - 1),
 * running at most MAX_CONCURRENCY requests at a time.
 *
 * Returns an ApiError if ANY page fails, or null if every page succeeded.
 */
async function fetchPagesConcurrently(
  tournamentId: string,
  pageNumbers: number[],
  sortBy: string,
  pages: PlayerStats[][],
): Promise<ApiResult<FantasyPlayerPool> | null> {
  const queue = [...pageNumbers];
  let firstError: ApiResult<FantasyPlayerPool> | null = null;

  async function worker(): Promise<void> {
    while (queue.length > 0) {
      // If another worker already hit an error, stop pulling new work.
      if (firstError) return;
      const pageNo = queue.shift();
      if (pageNo === undefined) return;

      const res = await fetchPlayerStats(
        tournamentId,
        pageNo,
        MAX_PAGE_SIZE,
        sortBy,
      );
      if (!res.success) {
        // Wrap with which page failed so the caller gets a clear message.
        firstError ??= {
          success: false,
          error: res.error,
          message: `Failed to load player-stats page ${pageNo} of ${pages.length} (${res.message})`,
          status: res.status,
          source: res.source,
        };
        return;
      }
      pages[pageNo - 1] = res.data.items;
    }
  }

  const workers = Array.from(
    { length: Math.min(MAX_CONCURRENCY, pageNumbers.length) },
    () => worker(),
  );
  await Promise.all(workers);

  return firstError;
}

/**
 * Derive the distinct SFL clubs present in a player pool. Used as the (only)
 * unauthenticated source of the real team list — e.g. for a user to self-declare
 * their club for team-group leaderboards. Players with no teamId are skipped.
 */
export function deriveTeams(players: FantasyPlayer[]): TeamRef[] {
  const byId = new Map<string, TeamRef>();
  for (const p of players) {
    if (!p.teamId) continue;
    const existing = byId.get(p.teamId);
    if (existing) {
      existing.playerCount += 1;
    } else {
      byId.set(p.teamId, {
        teamId: p.teamId,
        teamName: p.teamName ?? `Team ${p.teamId}`,
        playerCount: 1,
      });
    }
  }
  return [...byId.values()].sort((a, b) => b.playerCount - a.playerCount);
}

function normalizePlayer(p: PlayerStats): FantasyPlayer {
  return {
    playerId: p.playerId,
    name: p.playerName,
    teamId: p.teamId,
    teamName: p.teamName,
    goals: p.goals,
    assists: p.assists,
    yellowCards: p.yellowCards,
    redCards: p.redCards,
  };
}

/**
 * Stateful predicate that keeps only the first occurrence of each playerId.
 *
 * Players with NO id are always kept — the league data legitimately contains
 * the occasional id-less player, and silently dropping them would under-count
 * the pool. They just can't be de-duplicated against each other.
 */
function dedupeById(): (p: FantasyPlayer) => boolean {
  const seen = new Set<string>();
  return (p) => {
    if (!p.playerId) return true;
    if (seen.has(p.playerId)) return false;
    seen.add(p.playerId);
    return true;
  };
}
