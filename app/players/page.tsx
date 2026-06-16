import Link from "next/link";
import PlayersTable from "@/components/PlayersTable";
import { deriveTeams, getPlayerPool } from "@/lib/fantasy/playerPool";
import { fetchTournament } from "@/lib/sfleague/api";

// Assemble the pool fresh per request (the pool's own 5-min cache does the
// heavy lifting); `searchParams` also requires dynamic rendering.
export const dynamic = "force-dynamic";

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string }>;
}) {
  const { tournamentId: raw } = await searchParams;
  const tournamentId = raw && raw.trim() !== "" ? raw.trim() : "7";

  // Tournament name (cheap) + the full pool (the expensive part) in parallel.
  const [tournament, pool] = await Promise.all([
    fetchTournament(tournamentId),
    getPlayerPool(tournamentId),
  ]);

  const tournamentName = tournament.success ? tournament.data.name : null;

  return (
    <main className="container-app flex max-w-3xl flex-col gap-5 py-6">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Player pool</p>
        <h1 className="display text-4xl text-ink">
          {tournamentName ?? `Tournament ${tournamentId}`}
        </h1>
        <p className="text-sm text-ink-dim">
          Every player and their real league stats — your draft pool.
        </p>
      </header>

      {pool.success ? (
        <>
          <PlayersTable
            players={pool.data.players}
            teams={deriveTeams(pool.data.players)}
          />
          <p className="text-center text-xs text-ink-faint">
            {pool.data.players.length} players · {pool.data.pagesFetched} page
            {pool.data.pagesFetched === 1 ? "" : "s"}
            {pool.data.cached ? " · cached" : ""}
          </p>
        </>
      ) : (
        <ErrorState
          message={pool.message}
          kind={pool.error}
          tournamentId={tournamentId}
        />
      )}
    </main>
  );
}

function ErrorState({
  message,
  kind,
  tournamentId,
}: {
  message: string;
  kind: string;
  tournamentId: string;
}) {
  return (
    <div className="card p-6 text-sm" style={{ borderColor: "#ff5d5d55" }}>
      <p className="display text-xl text-red">Couldn't load the player pool</p>
      <p className="mt-1 text-ink-dim">{message}</p>
      <p className="mt-2 text-xs text-ink-faint">
        {kind} · tournament {tournamentId}
      </p>
      <Link
        href={`/players?tournamentId=${encodeURIComponent(tournamentId)}`}
        className="btn btn-ghost btn-sm mt-4"
      >
        Try again
      </Link>
    </div>
  );
}
