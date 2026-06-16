import { redirect } from "next/navigation";
import PredictionsBoard, {
  type PredictionFixture,
} from "@/components/PredictionsBoard";
import { getCurrentUser } from "@/lib/auth/session";
import {
  fixtureState,
  getFixtures,
  resolvePredictionNow,
} from "@/lib/fantasy/fixtures";
import { scorePrediction } from "@/lib/fantasy/predictionScoring";
import { getStore } from "@/lib/fantasy/store";
import { fetchTournament } from "@/lib/sfleague/api";

export const dynamic = "force-dynamic";

export default async function PredictionsPage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string; asOf?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { tournamentId: rawT, asOf } = await searchParams;
  const tournamentId = rawT && rawT.trim() !== "" ? rawT.trim() : "7";
  const now = resolvePredictionNow(asOf);

  const [tournament, fixturesRes, predictions] = await Promise.all([
    fetchTournament(tournamentId),
    getFixtures(tournamentId),
    getStore().getPredictions(user.id),
  ]);

  const tournamentName = tournament.success ? tournament.data.name : null;

  if (!fixturesRes.success) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <p className="font-semibold">Couldn't load fixtures</p>
          <p className="mt-1">{fixturesRes.message}</p>
        </div>
      </main>
    );
  }

  const predByMatch = new Map(predictions.map((p) => [p.matchId, p]));

  // Build view fixtures with state + the user's prediction + settled points.
  let totalPoints = 0;
  const viewFixtures: PredictionFixture[] = fixturesRes.data.map((f) => {
    const state = fixtureState(f, now);
    const pred = predByMatch.get(f.matchId);
    const actual =
      state === "settled" && f.homeScore != null && f.awayScore != null
        ? { homeScore: f.homeScore, awayScore: f.awayScore }
        : null;
    const scored =
      pred && actual
        ? scorePrediction(
            { homeScore: pred.homeScore, awayScore: pred.awayScore },
            actual,
          )
        : null;
    if (scored?.status === "settled") totalPoints += scored.points;

    return {
      matchId: f.matchId,
      matchday: f.matchday,
      homeTeam: f.homeTeam,
      awayTeam: f.awayTeam,
      kickoff: f.kickoff,
      state,
      actualHome: actual?.homeScore,
      actualAway: actual?.awayScore,
      predHome: pred?.homeScore,
      predAway: pred?.awayScore,
      points: scored?.points,
      exact: scored?.exactScore,
      correctOutcome: scored?.correctOutcome,
    };
  });

  const openCount = viewFixtures.filter((f) => f.state === "open").length;

  return (
    <main className="container-app flex max-w-2xl flex-col gap-5 py-6">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Predictions · {tournamentName ?? `Tournament ${tournamentId}`}</p>
        <h1 className="display text-4xl text-ink">Call the scores</h1>
        <p className="text-sm text-ink-dim">
          Correct result +3, exact score +5. Locks at kickoff. Bonus points add
          to your squad total.
        </p>
      </header>

      <PredictionsBoard
        fixtures={viewFixtures}
        tournamentId={tournamentId}
        asOf={asOf}
        totalPoints={totalPoints}
        openCount={openCount}
        clockNow={now.toISOString()}
        clockOverridden={Boolean(asOf || process.env.PREDICTION_NOW)}
        devClock={process.env.NODE_ENV !== "production"}
      />
    </main>
  );
}
