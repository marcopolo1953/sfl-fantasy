import ResultCard from "@/components/ResultCard";
import {
  SFLEAGUE_API_BASE,
  fetchAvailableMatchdays,
  fetchMatches,
  fetchPlayerStats,
  fetchStandings,
  fetchTournament,
  fetchTournaments,
} from "@/lib/sfleague/api";

// Always run these calls fresh on each request — this is a live dev probe.
export const dynamic = "force-dynamic";

/**
 * Dev-only verification page. Pass a tournament ID via `?tournamentId=N`
 * (defaults to 7 = "Spring/Summer 2026"). Every adapter call is rendered as a
 * typed result card. All endpoints below are PUBLIC reads mapped from the
 * OpenAPI spec — no auth required.
 */
export default async function ApiTestPage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string }>;
}) {
  const { tournamentId: raw } = await searchParams;
  const tournamentId = raw && raw.trim() !== "" ? raw.trim() : "7";

  const [tournaments, tournament, playerStats, standings, matchdays, matches] =
    await Promise.all([
      fetchTournaments(),
      fetchTournament(tournamentId),
      fetchPlayerStats(tournamentId, 1, 25, "overall"),
      fetchStandings(tournamentId),
      fetchAvailableMatchdays(tournamentId),
      fetchMatches(tournamentId, 1),
    ]);

  const tournamentName =
    tournament.success && tournament.data.name ? tournament.data.name : null;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">API adapter test</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Tournament{" "}
          <code className="text-neutral-700 dark:text-neutral-300">
            {tournamentId}
          </code>
          {tournamentName ? (
            <>
              {" "}
              — <span className="font-medium">{tournamentName}</span>
            </>
          ) : null}
          . Base URL:{" "}
          <code className="text-neutral-700 dark:text-neutral-300">
            {SFLEAGUE_API_BASE}
          </code>
        </p>

        <form method="get" className="mt-4 flex items-center gap-2">
          <label htmlFor="tournamentId" className="text-sm text-neutral-500">
            Tournament ID
          </label>
          <input
            id="tournamentId"
            name="tournamentId"
            defaultValue={tournamentId}
            inputMode="numeric"
            className="w-24 rounded-md border border-neutral-300 px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          />
          <button
            type="submit"
            className="rounded-md bg-emerald-600 px-3 py-1 text-sm font-medium text-white transition hover:bg-emerald-700"
          >
            Load
          </button>
        </form>
      </div>

      <SectionLabel>Public read endpoints (from OpenAPI spec)</SectionLabel>
      <ResultCard
        title="Tournaments (list all)"
        endpoint="GET /api/tournaments/list"
        result={tournaments}
      />
      <ResultCard
        title="Tournament detail"
        endpoint={`GET /api/tournaments/${tournamentId}`}
        result={tournament}
      />
      <ResultCard
        title="Player stats"
        endpoint={`GET /api/tournaments/${tournamentId}/player-stats?page=1&page_size=25&sort_by=overall`}
        result={playerStats}
      />
      <ResultCard
        title="Standings (group stage)"
        endpoint={`GET /api/tournaments/${tournamentId}/standings/groups`}
        result={standings}
      />
      <ResultCard
        title="Available matchdays"
        endpoint={`GET /api/tournaments/${tournamentId}/matches/matchdays`}
        result={matchdays}
      />
      <ResultCard
        title="Matches (matchday 1)"
        endpoint={`GET /api/tournaments/${tournamentId}/matches?matchday=1`}
        result={matches}
      />
    </main>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
      {children}
    </h2>
  );
}
