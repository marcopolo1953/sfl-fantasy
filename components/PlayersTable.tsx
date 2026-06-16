"use client";

import { useMemo, useState } from "react";
import type { FantasyPlayer } from "@/lib/fantasy/playerPool";

type SortKey = "goals" | "assists" | "yellowCards" | "redCards" | "name";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "goals", label: "Goals" },
  { key: "assists", label: "Assists" },
  { key: "yellowCards", label: "Yellows" },
  { key: "redCards", label: "Reds" },
  { key: "name", label: "A–Z" },
];

type TeamOption = { teamId: string; teamName: string; playerCount: number };

export default function PlayersTable({
  players,
  teams = [],
}: {
  players: FantasyPlayer[];
  teams?: TeamOption[];
}) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("goals");
  // "" = all clubs.
  const [clubId, setClubId] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    // search + club filter + sort all compose.
    const filtered = players.filter((p) => {
      if (clubId && p.teamId !== clubId) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.teamName ?? "").toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name);
      const d = (b[sortKey] as number) - (a[sortKey] as number);
      return d !== 0 ? d : a.name.localeCompare(b.name);
    });
  }, [players, query, sortKey, clubId]);

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search player or club…"
        className="input"
      />

      {/* Club filter pills (mirrors sfleague.nl "Filter by" / leaderboard tabs) */}
      {teams.length > 0 && (
        <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 hide-scrollbar">
          <button
            onClick={() => setClubId("")}
            className={`pill shrink-0 ${clubId === "" ? "pill-active" : ""}`}
          >
            All clubs
          </button>
          {teams.map((t) => (
            <button
              key={t.teamId}
              onClick={() => setClubId(t.teamId)}
              className={`pill shrink-0 ${clubId === t.teamId ? "pill-active" : ""}`}
            >
              {t.teamName}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
        <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-ink-faint">
          Sort
        </span>
        {SORTS.map((s) => (
          <button
            key={s.key}
            onClick={() => setSortKey(s.key)}
            className={`pill btn-sm shrink-0 ${sortKey === s.key ? "pill-active" : ""}`}
          >
            {s.label}
          </button>
        ))}
        <span className="ml-auto shrink-0 pl-2 text-xs text-ink-faint">
          {rows.length}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {rows.map((p, i) => (
          <PlayerCard key={p.playerId || `${p.name}-${i}`} rank={i + 1} player={p} />
        ))}
        {rows.length === 0 && (
          <p className="card p-8 text-center text-sm text-ink-faint">
            No players match your filters.
          </p>
        )}
      </div>
    </div>
  );
}

export function PlayerCard({
  rank,
  player,
}: {
  rank?: number;
  player: FantasyPlayer;
}) {
  return (
    <article className="card flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {rank != null && (
          <span className="display w-7 shrink-0 text-center text-lg text-ink-faint">
            {rank}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="display truncate text-lg leading-none text-ink">
            {player.name || "—"}
          </h3>
          <p className="mt-1 truncate text-xs text-ink-dim">
            {player.teamName || "Free agent"}
          </p>
        </div>
      </div>
      <div className="flex gap-1.5 sm:ml-auto">
        <Stat k="G" v={player.goals} />
        <Stat k="A" v={player.assists} />
        <Stat k="Y" v={player.yellowCards} tone="amber" />
        <Stat k="R" v={player.redCards} tone="red" />
      </div>
    </article>
  );
}

export function Stat({
  k,
  v,
  tone,
}: {
  k: string;
  v: number;
  tone?: "amber" | "red";
}) {
  const cls = v === 0 ? "stat stat-muted" : tone ? `stat stat-${tone}` : "stat";
  return (
    <span className={cls}>
      <span className="stat-val">{v}</span>
      <span className="stat-key">{k}</span>
    </span>
  );
}
