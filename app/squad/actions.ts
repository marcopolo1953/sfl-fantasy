"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { getStore, type FantasySquad } from "@/lib/fantasy/store";
import { validateSquad, type SquadValidationError } from "@/lib/fantasy/squadRules";

export type SaveSquadResult =
  | { ok: true; savedAt: string }
  | { ok: false; message: string; errors?: SquadValidationError[] };

/**
 * Persist a squad for the LOGGED-IN user. The owning userId is taken from the
 * session — never trusted from the client payload (a client can't save to
 * someone else's account). Re-validates with the SAME `validateSquad` the UI
 * uses; the client check is only for UX.
 */
export async function saveSquadAction(
  squad: FantasySquad,
): Promise<SaveSquadResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, message: "You must be logged in to save a squad." };
  }

  // Force ownership to the session user (ignore any client-supplied userId).
  const owned: FantasySquad = { ...squad, userId: user.id };

  const errors = validateSquad(owned);
  if (errors.length > 0) {
    return { ok: false, message: "Squad is invalid.", errors };
  }

  const savedAt = new Date().toISOString();
  await getStore().saveSquad(user.id, { ...owned, updatedAt: savedAt });
  return { ok: true, savedAt };
}
