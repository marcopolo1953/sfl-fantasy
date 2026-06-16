import Link from "next/link";
import { redirect } from "next/navigation";
import SquadBuilder from "@/components/SquadBuilder";
import { getCurrentUser } from "@/lib/auth/session";
import { getPlayerPool } from "@/lib/fantasy/playerPool";
import { getStore } from "@/lib/fantasy/store";
import { fetchTournament } from "@/lib/sfleague/api";

// Load fresh per request; the pool's own 5-min cache absorbs the cost.
export const dynamic = "force-dynamic";

export default async function SquadPage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string }>;
}) {
  // Protected: must be logged in to build a squad.
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { tournamentId: raw } = await searchParams;
  const tournamentId = raw && raw.trim() !== "" ? raw.trim() : "7";

  const [tournament, pool, existing] = await Promise.all([
    fetchTournament(tournamentId),
    getPlayerPool(tournamentId),
    getStore().getSquad(user.id),
  ]);

  const tournamentName = tournament.success ? tournament.data.name : null;

  // Only reuse a saved squad if it belongs to the tournament being viewed.
  const initialSquad =
    existing && existing.tournamentId === tournamentId ? existing : null;

  return (
    <main className="container-app flex max-w-5xl flex-col gap-4 py-5">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Squad builder · {tournamentName ?? `Tournament ${tournamentId}`}</p>
        <h1 className="display text-4xl text-ink">Pick your XI</h1>
        <p className="text-sm text-ink-dim">
          15 players · 100 credits · max 3 per club. Set a captain (×2) and vice.
        </p>
      </header>

      {pool.success ? (
        <SquadBuilder
          players={pool.data.players}
          initialSquad={initialSquad}
          tournamentId={tournamentId}
          userId={user.id}
          userLabel={user.displayName ?? user.email ?? "you"}
        />
      ) : (
        <div className="card p-6 text-sm" style={{ borderColor: "#ff5d5d55" }}>
          <p className="display text-xl text-red">Couldn't load the player pool</p>
          <p className="mt-1 text-ink-dim">{pool.message}</p>
          <Link
            href={`/squad?tournamentId=${encodeURIComponent(tournamentId)}`}
            className="btn btn-ghost btn-sm mt-4"
          >
            Try again
          </Link>
        </div>
      )}
    </main>
  );
}
