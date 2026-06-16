import Link from "next/link";
import LeaderboardView from "@/components/LeaderboardView";
import SeedButton from "@/components/SeedButton";
import { getCurrentUser } from "@/lib/auth/session";
import {
  fixtureState,
  getFixtures,
  resolvePredictionNow,
} from "@/lib/fantasy/fixtures";
import { buildLeaderboardRows } from "@/lib/fantasy/leaderboard";
import { getPlayerPool } from "@/lib/fantasy/playerPool";
import {
  sumPredictionPoints,
  type Scoreline,
} from "@/lib/fantasy/predictionScoring";
import { type ScoreableStats } from "@/lib/fantasy/scoring";
import { playerKey } from "@/lib/fantasy/squadRules";
import { getStore } from "@/lib/fantasy/store";
import { fetchTournament } from "@/lib/sfleague/api";

export const dynamic = "force-dynamic";

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string; asOf?: string }>;
}) {
  const { tournamentId: raw, asOf } = await searchParams;
  const tournamentId = raw && raw.trim() !== "" ? raw.trim() : "7";

  const [tournament, pool, fixturesRes, me] = await Promise.all([
    fetchTournament(tournamentId),
    getPlayerPool(tournamentId),
    getFixtures(tournamentId),
    getCurrentUser(),
  ]);
  const tournamentName = tournament.success ? tournament.data.name : null;

  if (!pool.success) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <p className="font-semibold">Couldn't load player stats</p>
          <p className="mt-1">{pool.message}</p>
        </div>
      </main>
    );
  }

  const store = getStore();

  // Squad-scoring stats lookup, keyed by playerKey.
  const statsByKey = new Map<string, ScoreableStats>();
  for (const p of pool.data.players) {
    statsByKey.set(playerKey(p), {
      goals: p.goals,
      assists: p.assists,
      yellowCards: p.yellowCards,
      redCards: p.redCards,
    });
  }

  // Settled results lookup for prediction points (null = not settled yet).
  const now = resolvePredictionNow(asOf);
  const resultsByMatch = new Map<string, Scoreline | null>();
  if (fixturesRes.success) {
    for (const f of fixturesRes.data) {
      const settled =
        fixtureState(f, now) === "settled" &&
        f.homeScore != null &&
        f.awayScore != null;
      resultsByMatch.set(
        f.matchId,
        settled ? { homeScore: f.homeScore!, awayScore: f.awayScore! } : null,
      );
    }
  }

  const users = await store.listUsers();
  const squads = new Map(
    await Promise.all(
      users.map(async (u) => [u.id, await store.getSquad(u.id)] as const),
    ),
  );
  const predictionPointsByUser = new Map(
    await Promise.all(
      users.map(async (u) => {
        const preds = await store.getPredictions(u.id);
        return [u.id, sumPredictionPoints(preds, resultsByMatch)] as const;
      }),
    ),
  );

  const rows = buildLeaderboardRows(
    users,
    squads,
    statsByKey,
    predictionPointsByUser,
  );

  return (
    <main className="container-app flex max-w-2xl flex-col gap-5 py-6">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Leaderboard · {tournamentName ?? `Tournament ${tournamentId}`}</p>
        <h1 className="display text-4xl text-ink">The table</h1>
        <p className="text-sm text-ink-dim">
          Combined = squad + predictions. Tap a club for its private league.
        </p>
      </header>

      {users.length === 0 ? (
        <div className="card p-8 text-center text-sm text-ink-dim">
          No managers yet.{" "}
          <Link href="/signup" className="font-semibold text-orange hover:underline">
            Sign up
          </Link>{" "}
          to be first on the board.
        </div>
      ) : (
        <LeaderboardView rows={rows} meUserId={me?.id ?? ""} />
      )}

      {process.env.NODE_ENV !== "production" &&
        process.env.ENABLE_DEV_SEED === "true" && <SeedButton />}
    </main>
  );
}
