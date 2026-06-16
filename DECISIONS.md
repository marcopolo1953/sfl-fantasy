# Decisions & handoff context

Key architectural decisions for the SFL Fantasy app, recorded so the eventual
handoff (to Aaron, who will host the real backend) is smooth. Each entry says
what we decided, why, and what changes later.

## 1. Auth: STANDALONE accounts now → league Firebase later

- **Now:** Real **standalone** email + password accounts (replacing the old
  hardcoded `dev-user-1`). The app keys off the logged-in **session user**
  everywhere (squad save/load, scoring, "You" highlighting).
- **Libraries (security — nothing hand-rolled):**
  - **bcryptjs** for password hashing (`lib/auth/password.ts`) — hash with
    `bcrypt.hash`, verify with constant-time `bcrypt.compare`. Passwords are
    **never** stored in plaintext, never logged.
  - **iron-session** for sessions (`lib/auth/session.ts`) — a signed +
    encrypted (sealed) cookie. We do **not** invent session tokens. The cookie
    holds only the user id; the full user is loaded from the store per request.
  - Basic validation (email format, password ≥ 8 chars, display name, club).
- **Why not NextAuth/Auth.js (the usual preference)?** Auth.js v5's supported
  peer range doesn't yet cover **Next 16 / React 19** (this project's stack).
  Rather than ship a subtly-broken auth, we used two focused vetted libraries
  that satisfy the same security bar. Swapping to Auth.js later (if pinned to a
  supported Next version) is contained to `lib/auth/*`.
- **Persistence caveat:** accounts live in the SAME in-memory store as squads,
  so they **do not persist across server restarts** (see §2). Dev only.
- **Later (Aaron):** migrate to the league's shared **Firebase Auth** — see the
  `TODO(auth-migration)` path in §10.

## 2. Fantasy DB: in-memory placeholder → real DB later (Aaron hosts)

- **Now:** `InMemoryFantasyStore` (in `lib/fantasy/store.ts`) — a process-memory
  implementation of the `FantasyStore` interface. **Does not persist across
  restarts and is not shared between instances.** Clearly banner-commented as a
  dev placeholder.
- **Later (Aaron):** A real database (Postgres / Firestore — host's choice)
  implementing the **same `FantasyStore` interface**. Swapping it is a one-line
  change in `getStore()`. No calling code changes.
- **Why:** The fantasy game is a separate layer from the read-only league API
  and will get its own host-provided DB. The seam keeps that future swap cheap.

## 3. League API is READ-ONLY (source of truth)

- The SFL league API (`lib/sfleague`) is the source of truth for players, teams,
  and real match results. We **never write** to it. All fantasy state
  (squads, predictions, users) lives in our own store.

## 4. Positions / formations: deferred (no data)

- The league data has **no position field** (no GK/DEF/MID/FWD). So there are
  **no position rules and no formation logic.**
- **Seam:** `positionsEnabled` flag (default `false`) in
  `lib/fantasy/squadRules.ts`, with a `validatePositions()` stub. When/if the
  league exposes positions, flip the flag and implement the checks there — no
  restructuring of the squad model required.

## 5. Prices are performance-derived (NOT a live market)

- A player's price is a **pure function of their real stats**
  (`computePrice` in `lib/fantasy/pricing.ts`): goals weighted most, assists
  less, cards a small reduction; clamped to a usable band (~3.5–13.0) and
  rounded to 0.1. There is **no live transfer market / supply-demand pricing.**
- **Why:** Simple, deterministic, and easy to tune in one place. A 100.0-credit
  budget over 15 players + max-3-per-club forces real trade-offs.
- Floor pricing makes it **robust to messy data**: a player with `null` id,
  missing stats, or all-zero stats still gets a valid floor price — never
  `NaN`/`undefined`.
- **Floor lowered 4.0 → 3.5** (2026-06-16) to widen the spread at the cheap end.
- **KNOWN TUNING TARGET:** pricing is not finalized. Now that scoring exists
  (see §8), prices and point values should be revisited **together** — the right
  balance (how much a budget actually constrains squads vs. how points spread)
  can only be judged with both in play. Both live in single, well-commented
  constants blocks (`pricing.ts`, `scoring.ts`) precisely so this is a cheap
  tweak later.

## 6. Purchase-price snapshotting (FPL-style)

- When a squad is saved, each pick stores its **`purchasePrice`** — the computed
  price at buy time — alongside the player id (`SquadPick` in
  `lib/fantasy/store.ts`). Budget math uses these snapshots.
- We **do NOT recompute a saved squad's cost from current prices.** As the
  season's stats (and therefore computed prices) change, a saved squad's budget
  stays coherent — mirroring FPL and preventing budgets from silently going
  over/under after the fact.

## 7. Messy-data tolerance

- Real league data is messy — we already hit a player with `playerId: null`
  (kept in the pool, not dropped). The fantasy layer references players by a
  stable **`playerKey`** (`squadRules.ts`): real id when present, else a
  name-based fallback. Pricing, validation, and squad save/load all tolerate
  null ids and zero-stat players without dropping or crashing.

## 8. Scoring basis: cumulative season totals (not per-gameweek)

- **Finding (confirmed against the live API):** the only per-player stat source
  keyed by `player_id` is `player-stats`, and it returns **cumulative season
  totals** — it ignores any matchday param. There is:
  - **no per-matchday per-player stat feed** keyed by id, and
  - **no per-player appearances / lineup data** anywhere.
  - Per-match events exist (`/matches/{id}/events`) but are keyed by **name
    only** (no ids), so per-matchday scoring would require fragile name matching.
- **Decision:** scoring (`lib/fantasy/scoring.ts`) operates on **cumulative
  season totals**. A squad's score is its starters' season-to-date totals — a
  valid leaderboard basis, but **"total", not "per-gameweek"** like real FPL.
- **Position-blind:** flat point values for everyone (no position data).
- **Appearance point (+1):** defined but effectively inert — no appearances
  field exists, so it only activates if such data appears later.
- **Captain ×2** is applied to starters only (bench never scores). A
  **vice-captain fallback seam** exists (`opts.featured`) for when per-period
  featuring data becomes available; today the captain always gets the ×2.

## 9. Team-group affiliation: self-declared now → verified via auth later

- **Leaderboards** (`lib/fantasy/leaderboard.ts`) come in two views: an
  **overall** ranking and **per-SFL-club groups** (the tribal feature — each
  fantasy user is ranked within the real club they play for).
- The grouping key is `FantasyUser.sflTeamId` / `sflTeamName`.
- **Now (no auth):** affiliation is **SELF-DECLARED** — the user picks their
  club from the real team list. The team list is **derived from the player pool**
  (`deriveTeams` in `playerPool.ts`), since there is no unauthenticated teams
  endpoint.
- **TODO(auth) — later (Aaron / Firebase):** the league's real source of a
  player's club is the **auth-gated `captain/{id}/context`** endpoint. Once
  Firebase auth lands, replace the self-declared `sflTeamId` with the VERIFIED
  value from that endpoint. The leaderboard logic doesn't change — only where
  `sflTeamId` comes from.
- **Ties:** equal points share a rank (standard competition ranking: 1, 2, 2,
  4 …). Users with no saved squad are kept and shown as "no squad yet" (0 pts),
  never dropped.
- **DEV SEED:** `lib/fantasy/devSeed.ts` creates ~10 fake users (each affiliated
  + auto-squad) so the board is populated before accounts exist. Idempotent and
  clearly labelled; delete the file + its one call in the leaderboard page to
  remove. Disappears entirely once real users exist.

## 10. TODO(auth-migration): standalone → league Firebase signup

When auth moves to the league's shared backend, the user record and signup were
deliberately shaped to mirror the league so this is a contained swap:

- **What the league provides:** `POST /api/auth/signup` takes a `SignupRequest`
  and returns a `SignupResponse` with **`player_id`** + **`firebase_uid`** and
  sets a **role** (`player` | `captain` | `admin`). Auth is then a Firebase ID
  token sent as the `authorization` header.
- **What changes (all inside `lib/auth/*` + the store):**
  1. `lib/auth/password.ts` → **deleted** (Firebase owns passwords).
  2. `lib/auth/session.ts` → replaced by Firebase session / ID-token
     verification. The rest of the app only depends on `getCurrentUser()`
     returning a `FantasyUser`, so that's the seam.
  3. `signUpAction` → calls the league signup instead of local `createUser`;
     store the returned `firebase_uid` → `FantasyUser.firebaseUid` and
     `player_id` → `FantasyUser.leaguePlayerId` (fields already on the type).
  4. `FantasyUser.passwordHash` → dropped; `role` maps straight to the league's
     `PlayerRole`. Our local `id` was the analog of `player_id`.
- **Bonus:** once authenticated, the user's **verified SFL club** comes from the
  auth-gated `captain/{id}/context`, replacing the self-declared affiliation
  from §9.
- The migration `TODO(auth-migration)` markers are in `store.ts`,
  `lib/auth/session.ts`, and `lib/auth/password.ts`.

## Dev seed is now opt-in (no auto-seed over real users)

- The leaderboard **no longer auto-seeds**. Fake `DEV SEED` users are added only
  via a dev-only button gated by `ENABLE_DEV_SEED=true` (the server action
  re-checks the flag). Seed users have no `passwordHash` (can't log in) and are
  idempotent, so they never silently mix into a real demo.

## 11. Predictions: scoring, the upcoming-vs-finished finding, and locking

**Data finding (probed on tournament 7):** the `matches?matchday=N` endpoint
returns everything predictions need — a unique **`match_id`**, **`home_team`**/
**`away_team`** (+ ids), an ISO **`start_datetime`** kickoff, final
**`home_score`**/**`away_score`** once played, and a **`status`** field
(`played` | `scheduled` | `cancelled` | `forfeit`) that cleanly distinguishes
finished from upcoming. BUT: **tournament 7 is entirely in the past** — all 119
matches are `played`, `upcoming_matches` is empty, and tournament 8 has no
fixtures scheduled yet. So the model fully supports predict→lock→settle, but
there are **no genuinely-upcoming fixtures in the current data window**.

**Scoring** (`lib/fantasy/predictionScoring.ts`, one constants block):
- Correct outcome (1/X/2): **+3**
- Exact score (also correct outcome): **+5 total** (+2 bonus on top)
- Wrong outcome: **0**
- No result yet → "pending", scores 0 until settled. Pure, never NaN.

**Locking rule:** a fixture is editable only while **OPEN = kickoff is in the
future** (`start_datetime > now`). Once kickoff passes it's locked; once a final
result exists it's `settled` and scored against `home_score`/`away_score`. The
lock is re-checked **server-side** in `savePredictionAction` against live
fixture data (the client can't bypass it). One prediction per (user, match);
re-saving before kickoff overwrites. In-memory caveat applies (resets on
restart).

**The "prediction clock" (dev/demo fallback):** because no real fixture is
currently upcoming, "now" is resolved by `resolvePredictionNow()` — an explicit
`?asOf=` param, else the `PREDICTION_NOW` env var, else the real clock. Setting
it to a mid-season date makes a real past matchday "open" to predict, and since
we already have its real result, it settles authentically. **Production leaves
it unset** → real now governs and `scheduled` fixtures open automatically.

**Leaderboards:** each row carries `squadPoints`, `predictionPoints`, and
`combinedPoints = squad + predictions`. Views: **Combined** (headline), Squad,
Predictions, and per-club — all from the same rows + ranker, so they stay
coherent. Squad scoring is reused (not reimplemented); prediction points are
summed via `sumPredictionPoints`.

## Validation is single-source-of-truth

- `validateSquad` (`lib/fantasy/squadRules.ts`) is the one definition of a legal
  squad. The UI uses it for live feedback **and** the server save path
  (`app/squad/actions.ts`) re-runs it before persisting. There is no second,
  divergent copy of the rules.
