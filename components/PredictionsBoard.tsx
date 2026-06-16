"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { savePredictionAction } from "@/app/predictions/actions";

export type PredictionFixture = {
  matchId: string;
  matchday: string;
  homeTeam: string;
  awayTeam: string;
  kickoff?: string;
  state: "open" | "locked_pending" | "settled";
  actualHome?: number;
  actualAway?: number;
  predHome?: number;
  predAway?: number;
  points?: number;
  exact?: boolean;
  correctOutcome?: boolean;
};

type Filter = "open" | "settled" | "all";

type Props = {
  fixtures: PredictionFixture[];
  tournamentId: string;
  asOf?: string;
  totalPoints: number;
  openCount: number;
  clockNow: string;
  clockOverridden: boolean;
  devClock: boolean;
};

export default function PredictionsBoard({
  fixtures,
  tournamentId,
  asOf,
  totalPoints,
  openCount,
  clockNow,
  clockOverridden,
  devClock,
}: Props) {
  const [filter, setFilter] = useState<Filter>(openCount > 0 ? "open" : "settled");
  const matchdays = useMemo(() => groupByMatchday(fixtures, filter), [fixtures, filter]);

  return (
    <div className="flex flex-col gap-4">
      {/* Summary */}
      <div className="card-2 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint">
            Prediction points
          </p>
          <p className="display text-3xl leading-none text-orange">{totalPoints}</p>
        </div>
        <p className="text-sm text-ink-dim">
          <span className="display text-ink">{openCount}</span> open to predict
        </p>
      </div>

      {devClock && (
        <ClockControl clockNow={clockNow} overridden={clockOverridden} />
      )}

      {/* Filter */}
      <div className="flex gap-1.5">
        {(["open", "settled", "all"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`pill flex-1 justify-center capitalize ${filter === f ? "pill-active" : ""}`}
          >
            {f}
          </button>
        ))}
      </div>

      <div key={filter} className="animate-fade flex flex-col gap-4">
        {matchdays.length === 0 ? (
          <p className="card p-8 text-center text-sm text-ink-faint">
            {filter === "open"
              ? "No fixtures are open to predict right now."
              : "Nothing to show here."}
          </p>
        ) : (
          matchdays.map((md) => (
            <section key={md.matchday}>
              <h2 className="eyebrow mb-2">Matchday {md.matchday}</h2>
              <div className="flex flex-col gap-2">
                {md.fixtures.map((f) => (
                  <FixtureCard
                    key={f.matchId}
                    fixture={f}
                    tournamentId={tournamentId}
                    asOf={asOf}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function ClockControl({
  clockNow,
  overridden,
}: {
  clockNow: string;
  overridden: boolean;
}) {
  const router = useRouter();
  const advance = (days: number) => {
    const d = new Date(clockNow);
    d.setUTCDate(d.getUTCDate() + days);
    const iso = d.toISOString().slice(0, 19);
    router.push(`/predictions?asOf=${encodeURIComponent(iso)}`);
  };
  return (
    <div className="card-2 flex flex-wrap items-center gap-2 p-3 text-xs">
      <span className="rounded bg-[#ffc23c22] px-2 py-1 font-semibold uppercase tracking-wide text-[var(--c-amber)]">
        Dev clock
      </span>
      <span className="text-ink-dim">{formatDate(clockNow)}</span>
      <button onClick={() => advance(14)} className="btn btn-ghost btn-sm">
        Advance 2 weeks
      </button>
      {overridden && (
        <button onClick={() => router.push("/predictions")} className="btn btn-ghost btn-sm">
          Live
        </button>
      )}
    </div>
  );
}

function FixtureCard({
  fixture,
  tournamentId,
  asOf,
}: {
  fixture: PredictionFixture;
  tournamentId: string;
  asOf?: string;
}) {
  const [home, setHome] = useState(fixture.predHome != null ? String(fixture.predHome) : "");
  const [away, setAway] = useState(fixture.predAway != null ? String(fixture.predAway) : "");
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const kickoff = formatKickoff(fixture.kickoff);

  function save() {
    setMsg(null);
    startTransition(async () => {
      const res = await savePredictionAction({
        tournamentId,
        matchday: fixture.matchday,
        matchId: fixture.matchId,
        homeScore: Number(home),
        awayScore: Number(away),
        asOf,
      });
      setMsg(res.ok ? { type: "ok", text: "Saved ✓" } : { type: "err", text: res.message });
    });
  }

  const hasPred = fixture.predHome != null && fixture.predAway != null;

  return (
    <article className="card p-3">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <span className="display truncate text-right text-base text-ink">
          {fixture.homeTeam}
        </span>

        {fixture.state === "open" ? (
          <div className="flex items-center gap-1.5">
            <ScoreInput value={home} onChange={setHome} label={fixture.homeTeam} />
            <span className="text-ink-faint">–</span>
            <ScoreInput value={away} onChange={setAway} label={fixture.awayTeam} />
          </div>
        ) : (
          <div className="display whitespace-nowrap px-2 text-xl text-ink">
            {fixture.state === "settled"
              ? `${fixture.actualHome}–${fixture.actualAway}`
              : "vs"}
          </div>
        )}

        <span className="display truncate text-left text-base text-ink">
          {fixture.awayTeam}
        </span>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[0.7rem] text-ink-faint">{kickoff}</span>

        {fixture.state === "open" ? (
          <div className="flex items-center gap-2">
            {msg && (
              <span className={`text-xs ${msg.type === "ok" ? "text-orange" : "text-red"}`}>
                {msg.text}
              </span>
            )}
            <button
              onClick={save}
              disabled={isPending || home === "" || away === ""}
              className="btn btn-primary btn-sm"
            >
              {isPending ? "…" : hasPred ? "Update" : "Save"}
            </button>
          </div>
        ) : fixture.state === "locked_pending" ? (
          <span className="text-xs text-ink-dim">
            {hasPred ? `Pick ${fixture.predHome}–${fixture.predAway} · ` : "No pick · "}
            locked
          </span>
        ) : (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-ink-dim">
              {hasPred ? `Pick ${fixture.predHome}–${fixture.predAway}` : "No pick"}
            </span>
            {hasPred && <PointsBadge points={fixture.points ?? 0} exact={fixture.exact} />}
          </div>
        )}
      </div>
    </article>
  );
}

function PointsBadge({ points, exact }: { points: number; exact?: boolean }) {
  const tone =
    points >= 5
      ? "bg-orange text-[#1b1205]"
      : points > 0
        ? "bg-orange-soft text-orange"
        : "card-2 text-ink-faint";
  return (
    <span className={`rounded-full px-2 py-1 font-bold ${tone}`}>
      +{points}
      {exact ? " exact" : ""}
    </span>
  );
}

function ScoreInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <input
      type="number"
      min={0}
      max={50}
      inputMode="numeric"
      aria-label={`${label} score`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="input h-11 w-12 px-0 text-center text-lg"
    />
  );
}

// Deterministic date formatting (no locale/timezone → no hydration mismatch).
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatKickoff(iso?: string): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m;
  const wd = new Date(Date.UTC(+y, +mo - 1, +d)).getUTCDay();
  return `${DAYS[wd]} ${+d} ${MONTHS[+mo - 1]}, ${h}:${mi}`;
}

function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d] = m;
  return `${+d} ${MONTHS[+mo - 1]} ${y}`;
}

function groupByMatchday(fixtures: PredictionFixture[], filter: Filter) {
  const match = (f: PredictionFixture) =>
    filter === "all" ||
    (filter === "open" && f.state === "open") ||
    (filter === "settled" && f.state !== "open");

  const order: string[] = [];
  const byMd = new Map<string, PredictionFixture[]>();
  for (const f of fixtures) {
    if (!match(f)) continue;
    if (!byMd.has(f.matchday)) {
      byMd.set(f.matchday, []);
      order.push(f.matchday);
    }
    byMd.get(f.matchday)!.push(f);
  }
  return order.map((matchday) => ({ matchday, fixtures: byMd.get(matchday)! }));
}
