/**
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │  DEV SEED — fake data so the leaderboard has something to rank.        │
 * │                                                                        │
 * │  Creates ~10 fake fantasy users, each affiliated with a real SFL club  │
 * │  and each given a valid auto-generated squad (budget + max-3-per-club  │
 * │  respected), saved via the FantasyStore.                               │
 * │                                                                        │
 * │  - IDEMPOTENT: re-running does not duplicate users (checked by id).    │
 * │  - DETERMINISTIC: no randomness, so squads/scores are reproducible.    │
 * │  - EASY TO REMOVE: delete this file + its one call in                  │
 * │    app/leaderboard/page.tsx. Nothing else depends on it.               │
 * │                                                                        │
 * │  This entire module disappears once real auth + real users exist.      │
 * └──────────────────────────────────────────────────────────────────────┘
 */

import { deriveTeams, type FantasyPlayer } from "./playerPool";
import { computePrice, PRICE_FLOOR } from "./pricing";
import {
  BUDGET,
  MAX_PER_CLUB,
  SQUAD_SIZE,
  STARTER_COUNT,
  playerKey,
} from "./squadRules";
import {
  type FantasySquad,
  type FantasyStore,
  type FantasyUser,
  type SquadPick,
} from "./store";

const SEED_PREFIX = "seed-user-";

// Fake players (the humans), assigned to real SFL clubs below.
const SEED_NAMES = [
  "Aaron K.",
  "Bram de Vries",
  "Chloé Martin",
  "Diego Romero",
  "Emma Sørensen",
  "Finn Jacobs",
  "Giulia Pozzi",
  "Hassan Amini",
  "Ivo Novak",
  "Jasper Wolff",
];

export type SeedResult = {
  created: number;
  skipped: number;
  totalUsers: number;
};

/**
 * Ensure the dev seed exists in the store. Safe to call on every page load.
 */
export async function ensureDevSeed(
  store: FantasyStore,
  players: FantasyPlayer[],
  tournamentId = "7",
): Promise<SeedResult> {
  const teams = deriveTeams(players).slice(0, 4); // top few clubs by size
  if (teams.length === 0) {
    return { created: 0, skipped: 0, totalUsers: 0 };
  }

  // Build seed specs: each user -> a real club + a "strength offset" that makes
  // stronger users pick better players (so the leaderboard has a real spread).
  const specs = SEED_NAMES.map((name, i) => ({
    id: `${SEED_PREFIX}${i + 1}`,
    name,
    team: teams[i % teams.length],
    offset: i * 5,
  }));
  // Force a deliberate TIE (same club + same squad) to exercise tie handling.
  if (specs.length >= 2) {
    specs[specs.length - 1].team = specs[specs.length - 2].team;
    specs[specs.length - 1].offset = specs[specs.length - 2].offset;
  }

  let created = 0;
  let skipped = 0;
  const now = new Date().toISOString();

  for (const spec of specs) {
    const existing = await store.getUser(spec.id);
    if (existing) {
      skipped++;
      continue;
    }
    const user: FantasyUser = {
      id: spec.id,
      displayName: spec.name,
      sflTeamId: spec.team.teamId,
      sflTeamName: spec.team.teamName,
      createdAt: now,
    };
    await store.saveUser(user);
    await store.saveSquad(
      spec.id,
      autoSquad(spec.id, tournamentId, players, spec.offset),
    );
    created++;
  }

  const totalUsers = (await store.listUsers()).length;
  return { created, skipped, totalUsers };
}

// ============================================================================
// Deterministic valid-squad generator (DEV only)
// ============================================================================

function autoSquad(
  userId: string,
  tournamentId: string,
  players: FantasyPlayer[],
  offset: number,
): FantasySquad {
  type Cand = { p: FantasyPlayer; key: string; price: number; base: number };
  const priced: Cand[] = players.map((p) => ({
    p,
    key: playerKey(p),
    price: computePrice(p),
    base: p.goals * 5 + p.assists * 3 - p.yellowCards - p.redCards * 3,
  }));

  // Stronger users (small offset) start higher up the quality-ranked list.
  const ranked = [...priced].sort((a, b) => b.base - a.base);
  const start = Math.min(Math.max(0, offset), Math.max(0, ranked.length - 1));
  const preferred = ranked.slice(start);
  const cheap = [...priced].sort((a, b) => a.price - b.price);

  const chosen: Cand[] = [];
  const club: Record<string, number> = {};
  const used = new Set<string>();
  let cost = 0;

  const canAdd = (x: Cand): boolean => {
    const c = x.p.teamId ?? "none";
    if (chosen.length >= SQUAD_SIZE) return false;
    if (used.has(x.key)) return false;
    if ((club[c] ?? 0) >= MAX_PER_CLUB) return false;
    // Reserve floor price for each remaining slot so we always reach 15 ≤ budget.
    const remainingAfter = SQUAD_SIZE - (chosen.length + 1);
    return cost + x.price + remainingAfter * PRICE_FLOOR <= BUDGET;
  };
  const add = (x: Cand): void => {
    const c = x.p.teamId ?? "none";
    club[c] = (club[c] ?? 0) + 1;
    used.add(x.key);
    chosen.push(x);
    cost += x.price;
  };

  for (const x of preferred) {
    if (chosen.length >= SQUAD_SIZE) break;
    if (canAdd(x)) add(x);
  }
  for (const x of cheap) {
    if (chosen.length >= SQUAD_SIZE) break;
    if (canAdd(x)) add(x);
  }

  // Best 11 by quality start; the rest go to the bench.
  chosen.sort((a, b) => b.base - a.base);
  const picks: SquadPick[] = chosen.map((x, i) =>
    i < STARTER_COUNT
      ? { playerId: x.key, teamId: x.p.teamId, purchasePrice: x.price, role: "starter" }
      : {
          playerId: x.key,
          teamId: x.p.teamId,
          purchasePrice: x.price,
          role: "bench",
          benchOrder: i - STARTER_COUNT + 1,
        },
  );

  return {
    userId,
    tournamentId,
    picks,
    captainId: picks[0]?.playerId ?? null,
    viceCaptainId: picks[1]?.playerId ?? null,
  };
}
