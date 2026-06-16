"use client";

import { useMemo, useState } from "react";
import {
  groupRowsByClub,
  rankBy,
  type LeaderboardMetric,
  type LeaderboardRow,
} from "@/lib/fantasy/leaderboard";

type Props = {
  rows: LeaderboardRow[];
  meUserId: string;
};

const OVERALL_TABS: { id: string; label: string; metric: LeaderboardMetric }[] = [
  { id: "combined", label: "Combined", metric: "combined" },
  { id: "squad", label: "Squad", metric: "squad" },
  { id: "predictions", label: "Predictions", metric: "predictions" },
];

export default function LeaderboardView({ rows, meUserId }: Props) {
  const groups = useMemo(() => groupRowsByClub(rows), [rows]);

  // The logged-in user's own club (derived from their row). Used to emphasize
  // their club's tab and default to it on load. Logged out → no club.
  const myTeamId = meUserId
    ? rows.find((r) => r.userId === meUserId)?.sflTeamId
    : undefined;
  const myTeamHasGroup = !!myTeamId && rows.some((r) => r.sflTeamId === myTeamId);

  // Default to your club's board when logged in; otherwise Overall.
  const [tabId, setTabId] = useState<string>(() =>
    myTeamHasGroup ? (myTeamId as string) : "combined",
  );

  const overall = OVERALL_TABS.find((t) => t.id === tabId);
  const { ranked, metric, showClub, title } = useMemo(() => {
    if (overall) {
      return {
        ranked: rankBy(rows, overall.metric),
        metric: overall.metric,
        showClub: true,
        title: overall.label,
      };
    }
    const g = groups.find((x) => x.sflTeamId === tabId);
    return {
      ranked: g ? rankBy(g.rows, "combined") : [],
      metric: "combined" as LeaderboardMetric,
      showClub: false,
      title: g?.sflTeamName ?? "",
    };
  }, [overall, tabId, rows, groups]);

  const podium = overall && ranked.length >= 3 ? ranked.slice(0, 3) : [];
  const listRows = podium.length ? ranked.slice(3) : ranked;

  return (
    <div className="flex flex-col gap-4">
      {/* Tabs as orange pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
        {OVERALL_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTabId(t.id)}
            className={`pill shrink-0 ${tabId === t.id ? "pill-active" : ""}`}
          >
            {t.label}
          </button>
        ))}
        {groups.length > 0 && <span className="w-px shrink-0 self-stretch bg-edge" />}
        {groups.map((g) => {
          const mine = g.sflTeamId === myTeamId;
          const active = tabId === g.sflTeamId;
          return (
            <button
              key={g.sflTeamId}
              onClick={() => setTabId(g.sflTeamId)}
              className={`pill shrink-0 ${active ? "pill-active" : mine ? "pill-mine" : ""}`}
            >
              {mine && <span aria-hidden="true">★</span>}
              {g.sflTeamName}
              {mine && (
                <span
                  className={`ml-1 rounded px-1 py-px text-[0.5rem] font-bold uppercase tracking-wider ${
                    active ? "bg-[#1b120524] text-[#1b1205]" : "bg-orange-soft text-orange"
                  }`}
                >
                  Your club
                </span>
              )}
            </button>
          );
        })}
      </div>

      {!overall && (
        <p className="text-xs text-ink-faint">
          {tabId === myTeamId ? (
            <>
              <span className="font-semibold text-orange">{title}</span> · your
              club — see how you rank among your teammates.
            </>
          ) : (
            <>{title} · private club league, ranked by combined points.</>
          )}
        </p>
      )}

      <div key={tabId} className="animate-fade flex flex-col gap-4">
        {podium.length === 3 && (
          <Podium rows={podium} metric={metric} meUserId={meUserId} />
        )}

        <div className="flex flex-col gap-2">
          {listRows.map((r) => (
            <RowCard
              key={r.userId}
              row={r}
              metric={metric}
              showClub={showClub}
              me={r.userId === meUserId}
            />
          ))}
          {ranked.length === 0 && (
            <p className="card p-8 text-center text-sm text-ink-faint">
              No managers here yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function value(row: LeaderboardRow, metric: LeaderboardMetric): number {
  return metric === "squad"
    ? row.squadPoints
    : metric === "predictions"
      ? row.predictionPoints
      : row.combinedPoints;
}

function Podium({
  rows,
  metric,
  meUserId,
}: {
  rows: LeaderboardRow[];
  metric: LeaderboardMetric;
  meUserId: string;
}) {
  // Order: 2nd, 1st, 3rd for the classic podium shape.
  const [first, second, third] = rows;
  const order = [
    { r: second, place: 2, h: "pt-6" },
    { r: first, place: 1, h: "" },
    { r: third, place: 3, h: "pt-9" },
  ];
  return (
    <div className="podium">
      {order.map(({ r, place, h }) => (
        <div key={r.userId} className={h}>
          <div className={`podium-step ${place === 1 ? "podium-1" : ""}`}>
            <div className="text-2xl">{place === 1 ? "🥇" : place === 2 ? "🥈" : "🥉"}</div>
            <p className="display mt-1 truncate text-base text-ink">
              {r.displayName}
            </p>
            {r.sflTeamName && (
              <p className="truncate text-[0.66rem] text-ink-faint">{r.sflTeamName}</p>
            )}
            <p className="display mt-1 text-2xl text-orange">{value(r, metric)}</p>
            {r.userId === meUserId && (
              <span className="mt-1 inline-block rounded bg-orange px-1.5 py-0.5 text-[10px] font-bold text-[#1b1205]">
                YOU
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function RowCard({
  row,
  metric,
  showClub,
  me,
}: {
  row: LeaderboardRow;
  metric: LeaderboardMetric;
  showClub: boolean;
  me: boolean;
}) {
  return (
    <article
      className={`card flex items-center gap-3 p-3 ${me ? "ring-2 ring-[var(--c-secondary)]" : ""}`}
    >
      <span className="display w-7 shrink-0 text-center text-lg text-ink-faint">
        {row.rank}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="display truncate text-base leading-none text-ink">
            {row.displayName}
          </h3>
          {me && (
            <span className="rounded bg-orange px-1.5 py-0.5 text-[10px] font-bold text-[#1b1205]">
              YOU
            </span>
          )}
        </div>
        <p className="mt-1 truncate text-xs text-ink-dim">
          {!row.hasSquad ? (
            <span className="text-ink-faint">No squad yet</span>
          ) : (
            <>
              {showClub && row.sflTeamName ? `${row.sflTeamName} · ` : ""}
              C contributes {row.captainPoints}
            </>
          )}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 text-right">
        <Mini label="SQ" v={row.squadPoints} active={metric === "squad"} />
        <Mini label="PR" v={row.predictionPoints} active={metric === "predictions"} />
        <Mini label="TOT" v={row.combinedPoints} active={metric === "combined"} />
      </div>
    </article>
  );
}

function Mini({ label, v, active }: { label: string; v: number; active: boolean }) {
  return (
    <span
      className={`flex w-12 flex-col items-center rounded-lg px-1 py-1 ${
        active ? "bg-orange-soft" : ""
      }`}
    >
      <span className={`display text-base leading-none ${active ? "text-orange" : "text-ink"}`}>
        {v}
      </span>
      <span className="text-[0.55rem] uppercase tracking-wider text-ink-faint">{label}</span>
    </span>
  );
}
