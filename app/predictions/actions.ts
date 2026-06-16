"use server";

import { getCurrentUser } from "@/lib/auth/session";
import {
  fixtureState,
  getFixture,
  resolvePredictionNow,
} from "@/lib/fantasy/fixtures";
import { getStore } from "@/lib/fantasy/store";

export type SavePredictionResult = { ok: true } | { ok: false; message: string };

const MAX_GOALS = 50;

/**
 * Save (or overwrite) the logged-in user's prediction for a fixture.
 *
 * Security/locking: the user comes from the session (never the client), and the
 * fixture's OPEN state is re-checked server-side against the authoritative
 * league data — a prediction can't be submitted/edited once the match has
 * kicked off.
 */
export async function savePredictionAction(input: {
  tournamentId: string;
  matchday: string;
  matchId: string;
  homeScore: number;
  awayScore: number;
  asOf?: string;
}): Promise<SavePredictionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "You must be logged in to predict." };

  const home = toGoals(input.homeScore);
  const away = toGoals(input.awayScore);
  if (home === null || away === null) {
    return { ok: false, message: "Enter whole-number scores (0–50)." };
  }

  // Authoritative lock check against real fixture data.
  const fixture = await getFixture(
    input.tournamentId,
    input.matchday,
    input.matchId,
  );
  if (!fixture) return { ok: false, message: "Fixture not found." };

  const now = resolvePredictionNow(input.asOf);
  if (fixtureState(fixture, now) !== "open") {
    return {
      ok: false,
      message: "This match has kicked off — predictions are locked.",
    };
  }

  await getStore().savePrediction(user.id, input.matchId, {
    userId: user.id,
    matchId: input.matchId,
    homeScore: home,
    awayScore: away,
    createdAt: new Date().toISOString(),
  });

  return { ok: true };
}

function toGoals(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > MAX_GOALS) return null;
  return Math.floor(n);
}
