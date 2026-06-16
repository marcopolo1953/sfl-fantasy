/**
 * SFL (Student Football League · Amsterdam) — External API Adapter
 * ============================================================================
 *
 * SINGLE SOURCE OF TRUTH for all communication with the external SFL API.
 *
 * RULES:
 *   - This is the ONLY module in the codebase allowed to perform network
 *     requests against the SFL API. Nothing else should import `fetch` against
 *     SFLEAGUE_API_BASE or know the raw endpoint shapes.
 *   - Every exported fetch function returns a typed `ApiResult<T>` and NEVER
 *     throws to the caller. Callers branch on `result.success`.
 *   - Raw upstream payloads (typed in ./types.ts) are normalized into the local
 *     camelCase domain types defined here, so the rest of the app depends on
 *     OUR shapes, not the upstream wire format.
 *
 * The upstream is a FastAPI service (Firebase Auth + Firestore + SQL). Paths
 * and schemas in this file are taken from the authoritative OpenAPI 3.1 spec at
 * the project root (`openapi.json`, "Student Football League API 0.1.0").
 *
 * ----------------------------------------------------------------------------
 * AUTH MAP (auth is NOT implemented yet — see below)
 * ----------------------------------------------------------------------------
 * PUBLIC reads (no `authorization` header) — implemented in this adapter:
 *   - GET /api/tournaments/list
 *   - GET /api/tournaments/{id}
 *   - GET /api/tournaments/{id}/player-stats?page&page_size&sort_by
 *   - GET /api/tournaments/{id}/standings/groups
 *   - GET /api/tournaments/{id}/matches?matchday={n}        (matchday REQUIRED)
 *   - GET /api/tournaments/{id}/matches/matchdays
 *
 * PUBLIC but not yet wrapped (single-entity reads / Stripe webhook, etc.):
 *   - GET /api/tournaments/{id}/groups/teams, /upcoming_matches,
 *     /knockouts/bracket, /team-stats/{team_id}, /matches/{id}/events
 *   - GET /api/matches/{id}, /api/players/{id}, /api/teams/{id},
 *     /api/tournament_teams/{id}, /api/tournament_groups/{id}
 *   - GET /api/leaderboards/podiums
 *
 * AUTHENTICATED (require an `authorization` header — Firebase ID token) — NOT
 * implemented here yet; listed so we know what auth unlocks:
 *   - POST /api/auth/signup is PUBLIC, but the player it creates is what later
 *     authenticates. (SignupRequest -> SignupResponse.)
 *   - Captain: POST /api/captain/submit-match-data (MatchDataSubmission),
 *     /api/captain/{id}/add-player(s), GET /api/captain/{id}/context, …
 *   - Admin: everything under /api/admin/** and /api/tournaments/admin/**,
 *     plus create/update/delete on teams, matches, standings, payments, …
 *   - Payments: /api/payments/** (checkout sessions, status) are authenticated.
 *
 * TODO(auth): add an optional Firebase ID token to `getJson` and the
 * authenticated function signatures when we implement login.
 */

import type {
  GroupStandingRow,
  GroupStandings,
  MatchdayMatch,
  MatchdayMatchGroup,
  MatchdayOption as WireMatchdayOption,
  PlayerStatRow,
  PlayerStatsResponse,
  Tournament as WireTournament,
  TournamentListItem,
} from "./types";

// ============================================================================
// Config
// ============================================================================

/**
 * TODO(config): Move this to an environment variable
 * (e.g. process.env.SFLEAGUE_API_BASE) before deploying.
 * NOTE: the base already includes the `/api` prefix; paths below are relative
 * to it (e.g. "tournaments/list" -> ".../api/tournaments/list").
 */
export const SFLEAGUE_API_BASE =
  "https://fast-api-414966100404.europe-west1.run.app/api";

/** Default request timeout in milliseconds. */
const DEFAULT_TIMEOUT_MS = 10_000;

// ============================================================================
// Result type — every public function returns this. Never throws.
// ============================================================================

export type ApiSuccess<T> = {
  success: true;
  data: T;
  /** The fully-qualified URL that was fetched (useful for debugging). */
  source: string;
};

export type ApiError = {
  success: false;
  /** Machine-readable category for branching in the UI. */
  error: ApiErrorKind;
  /** Human-readable message safe to surface in dev tooling. */
  message: string;
  /** HTTP status code when the failure came from a response. */
  status?: number;
  source: string;
};

export type ApiErrorKind =
  | "network" // fetch rejected / timeout / DNS
  | "http" // non-2xx response (other than the ones below)
  | "not_found" // 404
  | "bad_request" // 422/400 — e.g. a required query param is missing
  | "unauthorized" // 401/403 — needs auth we don't send yet
  | "parse" // body was not valid JSON / unexpected shape
  | "unknown";

export type ApiResult<T> = ApiSuccess<T> | ApiError;

// ============================================================================
// Normalized domain types (camelCase — what the rest of the app consumes)
// ============================================================================

/** A tournament/season. */
export type Tournament = {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  /** Stripe checkout link for joining/paying, if present. */
  paymentLinkUrl?: string;
};

/** A tournament summary as listed by /tournaments/list. */
export type TournamentSummary = {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
};

/** Per-player statistics. */
export type PlayerStats = {
  playerId: string;
  playerName: string;
  teamId?: string;
  teamName?: string;
  goals: number; // G
  assists: number; // A
  yellowCards: number; // Y
  redCards: number; // R
};

/** A paginated slice of player stats. */
export type PlayerStatsPage = {
  items: PlayerStats[];
  page: number;
  pageSize: number;
  total?: number;
  totalPages?: number;
};

/** One team's row in a group-stage table. */
export type StandingRow = {
  position: number;
  teamId: string;
  teamName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalDifference: number;
  points: number;
};

/** A competition group with its ordered standings. */
export type StandingsGroup = {
  groupId: string;
  groupName: string;
  rows: StandingRow[];
};

/** A single fixture/result. */
export type Match = {
  id: string;
  matchday?: string;
  groupId?: string;
  groupName?: string;
  homeTeamId?: string;
  awayTeamId?: string;
  homeTeam?: string;
  awayTeam?: string;
  homeScore?: number;
  awayScore?: number;
  homePenalties?: number;
  awayPenalties?: number;
  status?: string;
  startDatetime?: string;
  time?: string;
  pitch?: string;
  referee?: string;
};

/** Matches for a matchday, grouped by competition group. */
export type MatchGroup = {
  groupId?: string;
  groupName?: string;
  matches: Match[];
};

/** A selectable matchday. */
export type MatchdayOption = {
  value: string;
  label: string;
  firstMatchDate?: string;
};

// ============================================================================
// Low-level request helper — all fetching funnels through here.
// ============================================================================

type RawJson = unknown;

/**
 * Performs a GET request and returns either parsed JSON or a typed ApiError.
 * Centralizes timeout, status handling, and JSON parsing so the public
 * functions only deal with normalization.
 */
async function getJson(
  path: string,
  params?: Record<string, string | number | undefined>,
  init?: { timeoutMs?: number },
): Promise<ApiResult<RawJson>> {
  const url = buildUrl(path, params);
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    init?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      // Stats/fixtures change over time; don't serve stale cache by default.
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        success: false,
        error: classifyStatus(res.status),
        message: `Request failed with HTTP ${res.status} ${res.statusText}`,
        status: res.status,
        source: url,
      };
    }

    try {
      const json = (await res.json()) as RawJson;
      return { success: true, data: json, source: url };
    } catch {
      return {
        success: false,
        error: "parse",
        message: "Response body was not valid JSON.",
        status: res.status,
        source: url,
      };
    }
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    return {
      success: false,
      error: "network",
      message: aborted
        ? `Request timed out after ${init?.timeoutMs ?? DEFAULT_TIMEOUT_MS}ms`
        : err instanceof Error
          ? err.message
          : "Unknown network error",
      source: url,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function classifyStatus(status: number): ApiErrorKind {
  if (status === 404) return "not_found";
  if (status === 401 || status === 403) return "unauthorized";
  // FastAPI returns 422 when a required query param is missing/invalid.
  if (status === 422 || status === 400) return "bad_request";
  return "http";
}

function buildUrl(
  path: string,
  params?: Record<string, string | number | undefined>,
): string {
  const base = SFLEAGUE_API_BASE.replace(/\/$/, "");
  const clean = path.replace(/^\//, "");
  const url = new URL(`${base}/${clean}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

/** Encode a path segment (tournament IDs are simple, but be safe). */
function seg(value: string | number): string {
  return encodeURIComponent(String(value));
}

// ============================================================================
// Public fetch functions — all wrap PUBLIC read endpoints (no auth).
// ============================================================================

/**
 * `GET /api/tournaments/list` — all tournaments (most recent first upstream).
 */
export async function fetchTournaments(): Promise<
  ApiResult<TournamentSummary[]>
> {
  const res = await getJson("tournaments/list");
  if (!res.success) return res;

  const list: TournamentSummary[] = toArray<TournamentListItem>(res.data).map(
    (o) => ({
      id: String(o.tournament_id ?? ""),
      name: o.name ?? "",
      startDate: o.start_date ?? undefined,
      endDate: o.end_date ?? undefined,
    }),
  );

  return { success: true, data: list, source: res.source };
}

/**
 * `GET /api/tournaments/{id}` — tournament/season detail.
 */
export async function fetchTournament(
  tournamentId: string | number,
): Promise<ApiResult<Tournament>> {
  const res = await getJson(`tournaments/${seg(tournamentId)}`);
  if (!res.success) return res;

  const o = (res.data ?? {}) as Partial<WireTournament>;
  const tournament: Tournament = {
    id: String(o.tournament_id ?? tournamentId),
    name: o.name ?? "",
    startDate: o.start_date ?? undefined,
    endDate: o.end_date ?? undefined,
    paymentLinkUrl: o.stripe_payment_link_url ?? undefined,
  };

  return { success: true, data: tournament, source: res.source };
}

/**
 * `GET /api/tournaments/{id}/player-stats?page&page_size&sort_by` — per-player
 * stats (G / A / Y / R). Supports pagination + server-side sort.
 *
 * @param sortBy server-side sort key; defaults to "overall".
 */
export async function fetchPlayerStats(
  tournamentId: string | number,
  page = 1,
  pageSize = 50,
  sortBy = "overall",
): Promise<ApiResult<PlayerStatsPage>> {
  const res = await getJson(`tournaments/${seg(tournamentId)}/player-stats`, {
    page,
    page_size: pageSize,
    sort_by: sortBy,
  });
  if (!res.success) return res;

  const body = (res.data ?? {}) as Partial<PlayerStatsResponse>;
  const items: PlayerStats[] = toArray<PlayerStatRow>(body.rows).map((r) => ({
    playerId: String(r.player_id ?? ""),
    playerName: r.player_name ?? "",
    teamId: r.team_id != null ? String(r.team_id) : undefined,
    teamName: r.team_name ?? undefined,
    goals: numOr(r.goals, 0),
    assists: numOr(r.assists, 0),
    yellowCards: numOr(r.yellow_cards, 0),
    redCards: numOr(r.red_cards, 0),
  }));

  return {
    success: true,
    data: {
      items,
      page: numOr(body.page, page),
      pageSize: numOr(body.page_size, pageSize),
      total: body.total != null ? numOr(body.total, 0) : undefined,
      totalPages: body.total_pages != null ? numOr(body.total_pages, 0) : undefined,
    },
    source: res.source,
  };
}

/**
 * `GET /api/tournaments/{id}/standings/groups` — group-stage tables.
 * (This is the correct standings path; the earlier `/standings` guess was wrong.)
 */
export async function fetchStandings(
  tournamentId: string | number,
): Promise<ApiResult<StandingsGroup[]>> {
  const res = await getJson(`tournaments/${seg(tournamentId)}/standings/groups`);
  if (!res.success) return res;

  const groups: StandingsGroup[] = toArray<GroupStandings>(res.data).map(
    (g) => ({
      groupId: String(g.group_id ?? ""),
      groupName: g.group_name ?? "",
      rows: toArray<GroupStandingRow>(g.teams).map((t) => ({
        position: numOr(t.position, 0),
        teamId: String(t.team_id ?? ""),
        teamName: t.team_name ?? "",
        played: numOr(t.games, 0),
        won: numOr(t.wins, 0),
        drawn: numOr(t.draws, 0),
        lost: numOr(t.losses, 0),
        goalDifference: numOr(t.goal_diff, 0),
        points: numOr(t.points, 0),
      })),
    }),
  );

  return { success: true, data: groups, source: res.source };
}

/**
 * `GET /api/tournaments/{id}/matches?matchday={n}` — fixtures/results for a
 * single matchday, grouped by competition group.
 *
 * NOTE: `matchday` is a REQUIRED query param upstream (a string); omitting it
 * yields a 422 (returned here as `error: "bad_request"`).
 */
export async function fetchMatches(
  tournamentId: string | number,
  matchday: string | number = 1,
): Promise<ApiResult<MatchGroup[]>> {
  const res = await getJson(`tournaments/${seg(tournamentId)}/matches`, {
    matchday: String(matchday),
  });
  if (!res.success) return res;

  const groups: MatchGroup[] = toArray<MatchdayMatchGroup>(res.data).map(
    (g) => ({
      groupId: g.group_id != null ? String(g.group_id) : undefined,
      groupName: g.group_name ?? undefined,
      matches: toArray<MatchdayMatch>(g.matches).map((m) =>
        normalizeMatch(m, String(matchday)),
      ),
    }),
  );

  return { success: true, data: groups, source: res.source };
}

function normalizeMatch(m: MatchdayMatch, matchday: string): Match {
  return {
    id: String(m.match_id ?? ""),
    matchday,
    homeTeamId:
      m.home_tournament_team_id != null
        ? String(m.home_tournament_team_id)
        : undefined,
    awayTeamId:
      m.away_tournament_team_id != null
        ? String(m.away_tournament_team_id)
        : undefined,
    homeTeam: m.home_team ?? undefined,
    awayTeam: m.away_team ?? undefined,
    homeScore: m.home_score ?? undefined,
    awayScore: m.away_score ?? undefined,
    homePenalties: m.home_penalties ?? undefined,
    awayPenalties: m.away_penalties ?? undefined,
    status: m.status ?? undefined,
    startDatetime: m.start_datetime ?? undefined,
    time: m.time ?? undefined,
    pitch: m.pitch_name ?? m.pitch ?? undefined,
    referee: m.referee_name ?? m.referee ?? undefined,
  };
}

/**
 * `GET /api/tournaments/{id}/matches/matchdays` — which matchdays exist (and
 * the first match date of each). Handy for driving a matchday selector before
 * calling {@link fetchMatches}.
 */
export async function fetchAvailableMatchdays(
  tournamentId: string | number,
): Promise<ApiResult<MatchdayOption[]>> {
  const res = await getJson(
    `tournaments/${seg(tournamentId)}/matches/matchdays`,
  );
  if (!res.success) return res;

  const options: MatchdayOption[] = toArray<WireMatchdayOption>(res.data).map(
    (o) => ({
      value: String(o.value ?? ""),
      label: String(o.label ?? o.value ?? ""),
      firstMatchDate: o.first_match_date ?? undefined,
    }),
  );

  return { success: true, data: options, source: res.source };
}

// ----------------------------------------------------------------------------
// Small helpers
// ----------------------------------------------------------------------------

/** Coerce an unknown value into an array of T (defensive against drift). */
function toArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  return [];
}

function numOr(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}
