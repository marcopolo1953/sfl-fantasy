/**
 * Fantasy storage seam
 * ============================================================================
 *
 *   ┌────────────────────────────────────────────────────────────────────┐
 *   │  THIS FILE'S DEFAULT IMPLEMENTATION IS A DEV PLACEHOLDER.            │
 *   │                                                                      │
 *   │  `InMemoryFantasyStore` keeps everything in a plain object in the    │
 *   │  server process. That means:                                         │
 *   │    • IT DOES NOT PERSIST across restarts / redeploys.                │
 *   │    • IT IS NOT SHARED between server instances (no horizontal scale).│
 *   │    • Concurrent writers can race; there are no transactions.         │
 *   │                                                                      │
 *   │  It exists ONLY so the fantasy UI can be built before the real       │
 *   │  database exists. The real store (Postgres / Firestore / whatever    │
 *   │  the host provides) will implement the SAME `FantasyStore` interface  │
 *   │  and be returned from `getStore()` — changing that one line is the   │
 *   │  ONLY change required. No calling code should need to change.        │
 *   └────────────────────────────────────────────────────────────────────┘
 *
 * The fantasy game (squads, predictions, users) is a SEPARATE layer from the
 * read-only league API. Nothing here talks to the league; this is purely the
 * fantasy game's own persistence.
 *
 * Types are intentionally skeletal for now — squads/predictions will be
 * fleshed out in later prompts. The method signatures are what matter: they
 * define the contract a real database must satisfy.
 */

// ============================================================================
// Domain types (skeletal — expanded later)
// ============================================================================

/** A fantasy-game user account. `id` is the app's key everywhere. */
export type FantasyUser = {
  id: string;
  displayName?: string;
  email?: string;
  /** ISO timestamp. */
  createdAt?: string;

  // --- Auth (standalone now → league Firebase later) ---
  /**
   * bcrypt hash of the user's password. NEVER plaintext; NEVER sent to the
   * client. Seed/legacy users may not have one (they can't log in).
   *
   * TODO(auth-migration): when moving to the league's shared Firebase Auth
   * (POST /api/auth/signup), passwords are owned by Firebase — drop this field
   * and instead store the league's `firebase_uid` + `player_id` (see below).
   */
  passwordHash?: string;
  /**
   * Role, mirroring the league's PlayerRole so migration is a field rename.
   * Standalone users are always "player".
   */
  role?: "player" | "captain" | "admin";
  /**
   * League identity, populated only AFTER migrating to the league's signup.
   * Our local `id` is today's analog of the league's `player_id`.
   */
  firebaseUid?: string;
  leaguePlayerId?: number;

  // --- SFL team affiliation (basis for team-group leaderboards) ---
  /**
   * The real SFL club this fantasy user plays for. This is what makes the
   * game tribal — users are ranked within their club's group.
   *
   * TODO(auth): this is currently SELF-DECLARED (the user picks their club from
   * the real team list). Once Firebase auth lands, replace the self-declared
   * value with the VERIFIED affiliation from the league's auth-gated
   * `captain/{id}/context` endpoint. See DECISIONS.md §9.
   */
  sflTeamId?: string;
  sflTeamName?: string;
};

/**
 * One drafted player within a squad.
 *
 * CRITICAL — purchase-price snapshot: `purchasePrice` is the price computed at
 * the moment this player was bought. Budget math uses THIS value, never a
 * price recomputed from current stats. As the season's stats (and therefore
 * computed prices) change, a saved squad's cost stays coherent — exactly like
 * FPL. Do not recompute a saved squad's cost from live prices.
 */
export type SquadPick = {
  /**
   * Stable key for the player: the real league player id when present, or a
   * name-based fallback for the occasional id-less player (see
   * `playerKey()` in squadRules). Never empty.
   */
  playerId: string;
  /** SFL club id — stored so club-limit validation needs only the squad. */
  teamId?: string;
  /** Price at buy time (snapshot). Budget is the sum of these. */
  purchasePrice: number;
  /** Starting XI or bench. */
  role: "starter" | "bench";
  /** 1–4 bench priority; present only when `role === "bench"`. */
  benchOrder?: number;
};

/**
 * A user's fantasy squad for a tournament: 15 picks (11 starters + 4 bench),
 * a captain and vice-captain (both must be starters). Position/formation rules
 * are intentionally absent (the league has no position data) — see the
 * `positionsEnabled` seam in squadRules.
 */
export type FantasySquad = {
  userId: string;
  tournamentId: string;
  picks: SquadPick[];
  /** playerId of the captain (points ×2). Must be a starter. */
  captainId: string | null;
  /** playerId of the vice-captain. Must be a starter, and ≠ captain. */
  viceCaptainId: string | null;
  /** ISO timestamp of last save. */
  updatedAt?: string;
};

/**
 * A user's prediction for a single real match. Skeletal: a scoreline for now.
 * Richer prediction markets (first scorer, etc.) come later.
 */
export type FantasyPrediction = {
  userId: string;
  matchId: string;
  homeScore?: number;
  awayScore?: number;
  /** ISO timestamp of when the prediction was made/updated. */
  createdAt?: string;
};

// ============================================================================
// The contract every storage backend must satisfy
// ============================================================================

/**
 * The persistence contract for the fantasy game. All methods are async so a
 * real database (network-backed) is a drop-in replacement for the in-memory
 * dev store with no signature changes.
 */
export interface FantasyStore {
  // --- Squads ---
  saveSquad(userId: string, squad: FantasySquad): Promise<void>;
  getSquad(userId: string): Promise<FantasySquad | null>;

  // --- Predictions ---
  //
  // One prediction per (user, match): saving again overwrites. Lock enforcement
  // (no edits after kickoff) lives in the prediction action, not the store.
  // Same in-memory caveat as squads/accounts: predictions reset on restart.
  savePrediction(
    userId: string,
    matchId: string,
    prediction: FantasyPrediction,
  ): Promise<void>;
  getPredictions(userId: string): Promise<FantasyPrediction[]>;
  /** All users' predictions for one match (e.g. for settling / stats). */
  getPredictionsForMatch(matchId: string): Promise<FantasyPrediction[]>;

  // --- Users ---
  saveUser(user: FantasyUser): Promise<void>;
  getUser(userId: string): Promise<FantasyUser | null>;
  listUsers(): Promise<FantasyUser[]>;

  // --- Accounts (auth) ---
  /**
   * Create a new account. Generates the `id` (today's analog of the league's
   * `player_id`). `passwordHash` is a bcrypt hash — NEVER plaintext. Throws if
   * the email is already registered.
   */
  createUser(input: CreateUserInput): Promise<FantasyUser>;
  /** Look up an account by email (case-insensitive). */
  getUserByEmail(email: string): Promise<FantasyUser | null>;
}

/** Input for {@link FantasyStore.createUser}. */
export type CreateUserInput = {
  email: string;
  passwordHash: string;
  displayName: string;
  sflTeamId?: string;
  sflTeamName?: string;
};

// ============================================================================
// Dev placeholder implementation (see the banner at the top of this file)
// ============================================================================

export class InMemoryFantasyStore implements FantasyStore {
  // One squad per user (keyed by userId). Predictions keyed by userId then
  // matchId so re-predicting a match overwrites rather than duplicates.
  private squads = new Map<string, FantasySquad>();
  private predictions = new Map<string, Map<string, FantasyPrediction>>();
  private users = new Map<string, FantasyUser>();

  async saveSquad(userId: string, squad: FantasySquad): Promise<void> {
    this.squads.set(userId, { ...squad, userId });
  }

  async getSquad(userId: string): Promise<FantasySquad | null> {
    return this.squads.get(userId) ?? null;
  }

  async savePrediction(
    userId: string,
    matchId: string,
    prediction: FantasyPrediction,
  ): Promise<void> {
    let byMatch = this.predictions.get(userId);
    if (!byMatch) {
      byMatch = new Map();
      this.predictions.set(userId, byMatch);
    }
    byMatch.set(matchId, { ...prediction, userId, matchId });
  }

  async getPredictions(userId: string): Promise<FantasyPrediction[]> {
    const byMatch = this.predictions.get(userId);
    return byMatch ? [...byMatch.values()] : [];
  }

  async getPredictionsForMatch(matchId: string): Promise<FantasyPrediction[]> {
    const out: FantasyPrediction[] = [];
    for (const byMatch of this.predictions.values()) {
      const p = byMatch.get(matchId);
      if (p) out.push(p);
    }
    return out;
  }

  async saveUser(user: FantasyUser): Promise<void> {
    this.users.set(user.id, { ...user });
  }

  async getUser(userId: string): Promise<FantasyUser | null> {
    return this.users.get(userId) ?? null;
  }

  async listUsers(): Promise<FantasyUser[]> {
    return [...this.users.values()];
  }

  async getUserByEmail(email: string): Promise<FantasyUser | null> {
    const needle = email.trim().toLowerCase();
    for (const u of this.users.values()) {
      if (u.email && u.email.toLowerCase() === needle) return u;
    }
    return null;
  }

  async createUser(input: CreateUserInput): Promise<FantasyUser> {
    const email = input.email.trim().toLowerCase();
    if (await this.getUserByEmail(email)) {
      throw new Error("EMAIL_TAKEN");
    }
    const user: FantasyUser = {
      id: crypto.randomUUID(),
      email,
      displayName: input.displayName,
      passwordHash: input.passwordHash,
      role: "player",
      sflTeamId: input.sflTeamId,
      sflTeamName: input.sflTeamName,
      createdAt: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    return user;
  }
}

// ============================================================================
// Single accessor — the rest of the app uses ONLY this.
// ============================================================================
//
// To switch to a real database later, change just this function body to return
// `new PostgresFantasyStore(...)` (or Firestore, etc.). Nothing else changes.

let store: FantasyStore | null = null;

/** Returns the process-wide fantasy store singleton. */
export function getStore(): FantasyStore {
  if (!store) {
    store = new InMemoryFantasyStore();
  }
  return store;
}

// NOTE: real accounts (createUser/getUserByEmail) live in this SAME in-memory
// store, so — exactly like squads — they DO NOT persist across server restarts
// and are not shared between instances. This is the dev placeholder; Aaron's
// real DB will implement the same FantasyStore interface (see DECISIONS.md §2).
//
// The old hardcoded `DEV_USER_ID` ("dev-user-1") has been removed: the app now
// keys off the logged-in session user everywhere.
