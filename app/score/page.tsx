import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { getPlayerPool, type FantasyPlayer } from "@/lib/fantasy/playerPool";
import {
  SCORING,
  scoreSquad,
  type PlayerScore,
  type ScoreableStats,
} from "@/lib/fantasy/scoring";
import { playerKey } from "@/lib/fantasy/squadRules";
import { getStore } from "@/lib/fantasy/store";
import { fetchTournament } from "@/lib/sfleague/api";

export const dynamic = "force-dynamic";

export default async function ScorePage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string }>;
}) {
  const { tournamentId: raw } = await searchParams;
  const tournamentId = raw && raw.trim() !== "" ? raw.trim() : "7";

  const user = await getCurrentUser();

  const [tournament, pool, savedSquad] = await Promise.all([
    fetchTournament(tournamentId),
    getPlayerPool(tournamentId),
    user ? getStore().getSquad(user.id) : Promise.resolve(null),
  ]);

  const tournamentName = tournament.success ? tournament.data.name : null;

  const statsByKey = new Map<string, ScoreableStats>();
  const playerByKey = new Map<string, FantasyPlayer>();
  if (pool.success) {
    for (const p of pool.data.players) {
      const key = playerKey(p);
      statsByKey.set(key, {
        goals: p.goals,
        assists: p.assists,
        yellowCards: p.yellowCards,
        redCards: p.redCards,
      });
      playerByKey.set(key, p);
    }
  }

  const squad =
    savedSquad && savedSquad.tournamentId === tournamentId ? savedSquad : null;

  return (
    <main className="container-app flex max-w-2xl flex-col gap-5 py-6">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Scoring · {tournamentName ?? `Tournament ${tournamentId}`}</p>
        <h1 className="display text-4xl text-ink">Your points</h1>
        <p className="text-sm text-ink-dim">
          From real league stats. Only the 11 starters score; captain doubled.
        </p>
      </header>

      {!pool.success ? (
        <Notice title="Couldn't load player stats">{pool.message}</Notice>
      ) : !user ? (
        <Notice title="Log in to see your score">
          Your points are calculated from your saved squad.
          <div className="mt-3 flex gap-2">
            <Link href="/login?next=%2Fscore" className="btn btn-primary btn-sm">
              Log in
            </Link>
            <Link href="/signup?next=%2Fscore" className="btn btn-ghost btn-sm">
              Sign up
            </Link>
          </div>
        </Notice>
      ) : !squad ? (
        <Notice title="No squad yet">
          Build and save a squad, then come back to see it scored.
          <div className="mt-3">
            <Link href="/squad" className="btn btn-primary btn-sm">
              Build your squad
            </Link>
          </div>
        </Notice>
      ) : (
        <Breakdown score={scoreSquad(squad, statsByKey)} playerByKey={playerByKey} />
      )}

      <Legend />
    </main>
  );
}

function Breakdown({
  score,
  playerByKey,
}: {
  score: ReturnType<typeof scoreSquad>;
  playerByKey: Map<string, FantasyPlayer>;
}) {
  const starters = score.players
    .filter((p) => p.role === "starter")
    .sort((a, b) => b.points - a.points);
  const bench = score.players.filter((p) => p.role === "bench");

  return (
    <div className="flex flex-col gap-5">
      <div className="card relative overflow-hidden p-5" style={{ borderColor: "#f87d1155" }}>
        <div
          className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-25 blur-2xl"
          style={{ background: "var(--c-secondary)" }}
        />
        <p className="relative text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint">
          Squad total · starting XI
        </p>
        <p className="display relative text-6xl text-orange">{score.total}</p>
      </div>

      <section>
        <h2 className="eyebrow mb-2">Starting XI</h2>
        <div className="flex flex-col gap-2">
          {starters.map((r) => (
            <ScoreCard key={r.playerId} r={r} player={playerByKey.get(r.playerId)} counted />
          ))}
        </div>
      </section>

      <section>
        <h2 className="eyebrow mb-2">Bench · not counted</h2>
        <div className="flex flex-col gap-2">
          {bench.map((r) => (
            <ScoreCard key={r.playerId} r={r} player={playerByKey.get(r.playerId)} counted={false} />
          ))}
        </div>
      </section>
    </div>
  );
}

function ScoreCard({
  r,
  player,
  counted,
}: {
  r: PlayerScore;
  player?: FantasyPlayer;
  counted: boolean;
}) {
  const doubled = r.multiplier > 1;
  const n = (v: number | null | undefined) =>
    typeof v === "number" && Number.isFinite(v) ? v : 0;
  return (
    <article
      className={`card flex items-center gap-3 p-3 ${counted ? "" : "opacity-60"} ${
        doubled ? "ring-1 ring-[var(--c-secondary)]" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="display truncate text-base leading-none text-ink">
            {player?.name ?? r.playerId.replace(/^anon:/, "")}
          </h3>
          {r.isCaptain && (
            <span className="rounded bg-orange px-1.5 py-0.5 text-[10px] font-bold text-[#1b1205]">
              C ×{SCORING.captainMultiplier}
            </span>
          )}
          {r.isViceCaptain && (
            <span className="rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-navy">
              V
            </span>
          )}
        </div>
        <p className="mt-1 truncate text-xs text-ink-dim">
          {player?.teamName ?? ""} · {n(r.stats.goals)}G {n(r.stats.assists)}A{" "}
          {n(r.stats.yellowCards)}Y {n(r.stats.redCards)}R
        </p>
      </div>
      <div className="text-right">
        <p className="display text-2xl leading-none text-orange">{r.points}</p>
        {doubled && (
          <p className="text-[0.6rem] text-ink-faint">
            {r.basePoints}×{r.multiplier}
          </p>
        )}
      </div>
    </article>
  );
}

function Legend() {
  const items: [string, number][] = [
    ["Goal", SCORING.perGoal],
    ["Assist", SCORING.perAssist],
    ["Yellow", SCORING.perYellowCard],
    ["Red", SCORING.perRedCard],
  ];
  return (
    <div className="card p-4 text-xs text-ink-dim">
      <p className="eyebrow mb-2">How points work</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {items.map(([label, val]) => (
          <span key={label}>
            {label}{" "}
            <span className="font-semibold text-ink">{val > 0 ? `+${val}` : val}</span>
          </span>
        ))}
        <span>
          Captain <span className="font-semibold text-ink">×{SCORING.captainMultiplier}</span>
        </span>
      </div>
      <p className="mt-2 text-ink-faint">
        Season totals — the league has no per-matchday player stats.
      </p>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-5 text-sm">
      <p className="display text-xl text-ink">{title}</p>
      <div className="mt-1 text-ink-dim">{children}</div>
    </div>
  );
}
