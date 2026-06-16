"use server";

import { revalidatePath } from "next/cache";
import { ensureDevSeed } from "@/lib/fantasy/devSeed";
import { getPlayerPool } from "@/lib/fantasy/playerPool";
import { getStore } from "@/lib/fantasy/store";

/**
 * Populate the leaderboard with fake DEV SEED users. Gated behind an env flag
 * so it can NEVER run in production or pollute a real demo by accident. The
 * seed is idempotent and never touches real signups (real users have a
 * passwordHash; seed users don't).
 */
export async function seedDevDataAction(
  tournamentId = "7",
): Promise<{ ok: boolean; message: string }> {
  const enabled =
    process.env.NODE_ENV !== "production" &&
    process.env.ENABLE_DEV_SEED === "true";
  if (!enabled) {
    return { ok: false, message: "Dev seeding is disabled." };
  }
  const pool = await getPlayerPool(tournamentId);
  if (!pool.success) {
    return { ok: false, message: "Couldn't load player pool to seed." };
  }
  const res = await ensureDevSeed(getStore(), pool.data.players, tournamentId);
  revalidatePath("/leaderboard");
  return {
    ok: true,
    message: `Seed complete — ${res.created} created, ${res.skipped} already present (${res.totalUsers} users total).`,
  };
}
