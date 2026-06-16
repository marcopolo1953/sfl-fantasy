"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { saveSquadAction } from "@/app/squad/actions";
import { computePrice } from "@/lib/fantasy/pricing";
import type { FantasyPlayer } from "@/lib/fantasy/playerPool";
import type { FantasySquad, SquadPick } from "@/lib/fantasy/store";
import {
  BENCH_COUNT,
  BUDGET,
  MAX_PER_CLUB,
  SQUAD_SIZE,
  STARTER_COUNT,
  budgetRemaining,
  playerKey,
  squadCost,
  validateSquad,
} from "@/lib/fantasy/squadRules";

type PickMeta = {
  role: "starter" | "bench";
  benchOrder?: number;
  purchasePrice: number;
};
type Working = {
  picks: Record<string, PickMeta>;
  captain: string | null;
  vice: string | null;
};

type Props = {
  players: FantasyPlayer[];
  initialSquad: FantasySquad | null;
  tournamentId: string;
  userId: string;
  userLabel: string;
};

type Anchor = { key: string; rect: DOMRect };

const fmt = (n: number) => n.toFixed(1);

export default function SquadBuilder({
  players,
  initialSquad,
  tournamentId,
  userId,
  userLabel,
}: Props) {
  const priced = useMemo(
    () => players.map((p) => ({ player: p, key: playerKey(p), price: computePrice(p) })),
    [players],
  );
  const byKey = useMemo(() => {
    const m = new Map<string, FantasyPlayer>();
    for (const { player, key } of priced) m.set(key, player);
    return m;
  }, [priced]);

  const [working, setWorking] = useState<Working>(() => initWorking(initialSquad));
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [mobileView, setMobileView] = useState<"team" | "pool">("team");

  // Stagger the first reveal only; later-added tokens animate instantly.
  const [revealed, setRevealed] = useState(false);
  useEffect(() => setRevealed(true), []);

  const getPlayer = (key: string): FantasyPlayer => byKey.get(key) ?? ghostPlayer(key);

  const squad: FantasySquad = useMemo(() => {
    const picks: SquadPick[] = Object.entries(working.picks).map(([key, meta]) => {
      const p = byKey.get(key);
      return {
        playerId: key,
        teamId: p?.teamId,
        purchasePrice: meta.purchasePrice,
        role: meta.role,
        benchOrder: meta.role === "bench" ? meta.benchOrder : undefined,
      };
    });
    return {
      userId,
      tournamentId,
      picks,
      captainId: working.captain,
      viceCaptainId: working.vice,
    };
  }, [working, byKey, userId, tournamentId]);

  const errors = useMemo(() => validateSquad(squad), [squad]);
  const isValid = errors.length === 0;
  const cost = squadCost(squad);
  const remaining = budgetRemaining(squad);
  const total = squad.picks.length;
  const starterCount = squad.picks.filter((p) => p.role === "starter").length;
  const benchCount = squad.picks.filter((p) => p.role === "bench").length;

  const remDisp = useCountUp(remaining);
  const costDisp = useCountUp(cost);

  const clubSummary = useMemo(() => {
    const m = new Map<string, { name: string; count: number }>();
    for (const pk of squad.picks) {
      const p = getPlayer(pk.playerId);
      const id = p.teamId ?? "—";
      const name = p.teamName ?? "Unknown club";
      const cur = m.get(id) ?? { name, count: 0 };
      cur.count += 1;
      m.set(id, cur);
    }
    return [...m.entries()].sort((a, b) => b[1].count - a[1].count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [squad]);

  // ---- Mutations (unchanged logic) ----------------------------------------
  function addPlayer(player: FantasyPlayer) {
    const key = playerKey(player);
    setWorking((w) => {
      if (w.picks[key]) return w;
      if (Object.keys(w.picks).length >= SQUAD_SIZE) return w;
      if (player.teamId && clubCountIn(w, byKey, player.teamId) >= MAX_PER_CLUB) return w;
      const starters = countRole(w, "starter");
      const role: PickMeta["role"] = starters < STARTER_COUNT ? "starter" : "bench";
      const meta: PickMeta = {
        role,
        purchasePrice: computePrice(player),
        benchOrder: role === "bench" ? nextBenchOrder(benchOrders(w)) : undefined,
      };
      return { ...w, picks: { ...w.picks, [key]: meta } };
    });
  }

  function removePlayer(key: string) {
    setAnchor((a) => (a?.key === key ? null : a));
    setWorking((w) => {
      if (!w.picks[key]) return w;
      const picks = { ...w.picks };
      delete picks[key];
      return {
        picks: renumberBench(picks),
        captain: w.captain === key ? null : w.captain,
        vice: w.vice === key ? null : w.vice,
      };
    });
  }

  function setRole(key: string, role: PickMeta["role"]) {
    setWorking((w) => {
      const meta = w.picks[key];
      if (!meta || meta.role === role) return w;
      const picks = { ...w.picks };
      if (role === "bench") {
        picks[key] = { ...meta, role: "bench", benchOrder: nextBenchOrder(benchOrders(w)) };
      } else {
        picks[key] = { ...meta, role: "starter", benchOrder: undefined };
      }
      const captain = role === "bench" && w.captain === key ? null : w.captain;
      const vice = role === "bench" && w.vice === key ? null : w.vice;
      return { picks: renumberBench(picks), captain, vice };
    });
  }

  function moveBench(key: string, dir: -1 | 1) {
    setWorking((w) => {
      const ordered = Object.entries(w.picks)
        .filter(([, m]) => m.role === "bench")
        .sort((a, b) => (a[1].benchOrder ?? 0) - (b[1].benchOrder ?? 0));
      const idx = ordered.findIndex(([k]) => k === key);
      const swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= ordered.length) return w;
      const picks = { ...w.picks };
      const a = ordered[idx][0];
      const b = ordered[swap][0];
      const ao = picks[a].benchOrder;
      const bo = picks[b].benchOrder;
      picks[a] = { ...picks[a], benchOrder: bo };
      picks[b] = { ...picks[b], benchOrder: ao };
      return { ...w, picks };
    });
  }

  function setCaptain(key: string) {
    setWorking((w) => {
      if (w.picks[key]?.role !== "starter") return w;
      return { ...w, captain: key, vice: w.vice === key ? null : w.vice };
    });
  }
  function setVice(key: string) {
    setWorking((w) => {
      if (w.picks[key]?.role !== "starter") return w;
      return { ...w, vice: key, captain: w.captain === key ? null : w.captain };
    });
  }

  // Re-anchor the popover to a token after the bench reorders (token moved).
  function reanchor(key: string) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-token-key="${cssEscape(key)}"]`);
      if (el) setAnchor({ key, rect: el.getBoundingClientRect() });
    });
  }

  // ---- Save (unchanged) ---------------------------------------------------
  const [isPending, startTransition] = useTransition();
  const [saveMsg, setSaveMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  function onSave() {
    setSaveMsg(null);
    if (!isValid) {
      setSaveMsg({ type: "err", text: "Fix the items below before saving." });
      return;
    }
    startTransition(async () => {
      const res = await saveSquadAction(squad);
      setSaveMsg(
        res.ok
          ? { type: "ok", text: "Squad saved ✓" }
          : { type: "err", text: res.errors?.[0]?.message ?? res.message ?? "Save failed." },
      );
    });
  }

  // ---- View data ----------------------------------------------------------
  const starters = squad.picks
    .filter((p) => p.role === "starter")
    .map((p) => ({ pick: p, player: getPlayer(p.playerId) }));
  const bench = squad.picks
    .filter((p) => p.role === "bench")
    .sort((a, b) => (a.benchOrder ?? 0) - (b.benchOrder ?? 0))
    .map((p) => ({ pick: p, player: getPlayer(p.playerId) }));

  const activeMeta = anchor ? working.picks[anchor.key] : undefined;

  const onToken = (key: string, rect: DOMRect) =>
    setAnchor((a) => (a?.key === key ? null : { key, rect }));

  return (
    <div className="flex flex-col gap-4">
      {/* Sticky budget bar */}
      <div className="sticky top-16 z-30">
        <div className="card-2 flex items-center justify-between gap-3 px-4 py-3 backdrop-blur">
          <div>
            <p className="text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint">Remaining</p>
            <p
              className={`display text-3xl leading-none tabular-nums ${
                remaining < 0 ? "text-red" : "text-orange"
              }`}
            >
              {fmt(remDisp)}
            </p>
          </div>
          <div className="flex items-center gap-4 text-right">
            <Metric label="Picked" value={`${total}/${SQUAD_SIZE}`} good={total === SQUAD_SIZE} />
            <Metric label="Spent" value={fmt(costDisp)} />
            <span
              className={`hidden h-2.5 w-2.5 rounded-full transition-colors sm:block ${
                isValid ? "bg-orange" : "bg-[var(--c-amber)]"
              }`}
              title={isValid ? "Valid squad" : "Incomplete"}
            />
          </div>
        </div>
      </div>

      {/* Mobile view toggle */}
      <div className="flex gap-1.5 lg:hidden">
        <button
          onClick={() => setMobileView("team")}
          className={`pill flex-1 justify-center ${mobileView === "team" ? "pill-active" : ""}`}
        >
          My team
        </button>
        <button
          onClick={() => setMobileView("pool")}
          className={`pill flex-1 justify-center ${mobileView === "pool" ? "pill-active" : ""}`}
        >
          Add players
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
        {/* TEAM column */}
        <div className={`${mobileView === "team" ? "flex" : "hidden"} flex-col gap-4 lg:flex`}>
          <Pitch
            starters={starters}
            captain={working.captain}
            vice={working.vice}
            activeKey={anchor?.key ?? null}
            stagger={!revealed}
            onToken={onToken}
          />

          <div>
            <h2 className="eyebrow mb-2">
              Bench · {benchCount}/{BENCH_COUNT}
            </h2>
            <div className="flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
              {bench.length === 0 && <p className="text-sm text-ink-faint">No bench players yet.</p>}
              {bench.map(({ pick, player }, i) => (
                <Token
                  key={pick.playerId}
                  tokenKey={pick.playerId}
                  player={player}
                  price={pick.purchasePrice}
                  badge={pick.benchOrder ? `${pick.benchOrder}` : undefined}
                  active={anchor?.key === pick.playerId}
                  revealDelay={!revealed ? `${Math.min(i, 12) * 28}ms` : "0ms"}
                  onToken={onToken}
                />
              ))}
            </div>
          </div>

          {clubSummary.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {clubSummary.map(([id, { name, count }]) => (
                <span
                  key={id}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    count > MAX_PER_CLUB
                      ? "bg-[#ff5d5d22] text-red"
                      : count === MAX_PER_CLUB
                        ? "bg-[#ffc23c22] text-[var(--c-amber)]"
                        : "card-2 text-ink-dim"
                  }`}
                >
                  {name} {count}/{MAX_PER_CLUB}
                </span>
              ))}
            </div>
          )}

          <Validation errors={errors} isValid={isValid} empty={total === 0} />
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={onSave} disabled={isPending} className="btn btn-primary">
              {isPending ? "Saving…" : "Save squad"}
            </button>
            {saveMsg && (
              <span
                className={`animate-fade text-sm font-medium ${
                  saveMsg.type === "ok" ? "text-orange" : "text-red"
                }`}
              >
                {saveMsg.text}
              </span>
            )}
            <span className="ml-auto text-xs text-ink-faint">{userLabel}</span>
          </div>
        </div>

        {/* POOL column */}
        <div className={`${mobileView === "pool" ? "block" : "hidden"} lg:block`}>
          <PoolPanel
            priced={priced}
            selectedKeys={new Set(Object.keys(working.picks))}
            squadFull={total >= SQUAD_SIZE}
            remaining={remaining}
            clubAtLimit={(teamId) => !!teamId && clubCountIn(working, byKey, teamId) >= MAX_PER_CLUB}
            onAdd={addPlayer}
          />
        </div>
      </div>

      {/* Tap-a-player popover */}
      {anchor && activeMeta && (
        <PlayerPopover
          anchor={anchor.rect}
          name={getPlayer(anchor.key).name}
          isStarter={activeMeta.role === "starter"}
          isCaptain={working.captain === anchor.key}
          isVice={working.vice === anchor.key}
          onClose={() => setAnchor(null)}
          onCaptain={() => {
            setCaptain(anchor.key);
            setAnchor(null);
          }}
          onVice={() => {
            setVice(anchor.key);
            setAnchor(null);
          }}
          onToggleRole={() => {
            setRole(anchor.key, activeMeta.role === "starter" ? "bench" : "starter");
            setAnchor(null);
          }}
          onUp={() => {
            moveBench(anchor.key, -1);
            reanchor(anchor.key);
          }}
          onDown={() => {
            moveBench(anchor.key, 1);
            reanchor(anchor.key);
          }}
          onRemove={() => removePlayer(anchor.key)}
        />
      )}
    </div>
  );
}

function Metric({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div>
      <p className="text-[0.62rem] uppercase tracking-[0.12em] text-ink-faint">{label}</p>
      <p className={`display text-lg leading-none tabular-nums ${good ? "text-orange" : "text-ink"}`}>
        {value}
      </p>
    </div>
  );
}

// ============================================================================
// Pitch + Token
// ============================================================================
function Pitch({
  starters,
  captain,
  vice,
  activeKey,
  stagger,
  onToken,
}: {
  starters: { pick: SquadPick; player: FantasyPlayer }[];
  captain: string | null;
  vice: string | null;
  activeKey: string | null;
  stagger: boolean;
  onToken: (key: string, rect: DOMRect) => void;
}) {
  const rows = chunk(starters, 4);
  let idx = 0;
  return (
    <div className="pitch min-h-[300px]">
      {starters.length === 0 ? (
        <div className="relative z-10 flex h-full min-h-[260px] items-center justify-center text-center">
          <p className="max-w-[12rem] text-sm text-white/80">
            Your starting XI appears here. Add players from the pool.
          </p>
        </div>
      ) : (
        rows.map((row, r) => (
          <div key={r} className="pitch-row">
            {row.map(({ pick, player }) => {
              const d = stagger ? `${Math.min(idx, 12) * 28}ms` : "0ms";
              idx++;
              return (
                <Token
                  key={pick.playerId}
                  tokenKey={pick.playerId}
                  player={player}
                  price={pick.purchasePrice}
                  captain={captain === pick.playerId}
                  vice={vice === pick.playerId}
                  active={activeKey === pick.playerId}
                  revealDelay={d}
                  onToken={onToken}
                />
              );
            })}
          </div>
        ))
      )}
    </div>
  );
}

function Token({
  tokenKey,
  player,
  price,
  captain,
  vice,
  badge,
  active,
  revealDelay,
  onToken,
}: {
  tokenKey: string;
  player: FantasyPlayer;
  price: number;
  captain?: boolean;
  vice?: boolean;
  badge?: string;
  active?: boolean;
  revealDelay?: string;
  onToken: (key: string, rect: DOMRect) => void;
}) {
  return (
    <button
      type="button"
      data-token-key={tokenKey}
      onClick={(e) => onToken(tokenKey, e.currentTarget.getBoundingClientRect())}
      className="token"
      style={{ ["--reveal-delay" as string]: revealDelay ?? "0ms" }}
      aria-haspopup="menu"
      aria-expanded={active}
    >
      <span
        className="token-disc"
        style={active ? { boxShadow: "0 0 0 3px var(--c-secondary), 0 4px 12px #00000050" } : undefined}
      >
        {badge ?? (player.name?.[0] ?? "?").toUpperCase()}
        {captain && <span className="armband">C</span>}
        {vice && !captain && <span className="armband armband-v">V</span>}
      </span>
      <span className="token-name">{player.name || "—"}</span>
      <span className="token-price">{fmt(price)}</span>
    </button>
  );
}

// ============================================================================
// Popover (portal-rendered → never clipped by the pitch)
// ============================================================================
function PlayerPopover({
  anchor,
  name,
  isStarter,
  isCaptain,
  isVice,
  onCaptain,
  onVice,
  onToggleRole,
  onUp,
  onDown,
  onRemove,
  onClose,
}: {
  anchor: DOMRect;
  name: string;
  isStarter: boolean;
  isCaptain: boolean;
  isVice: boolean;
  onCaptain: () => void;
  onVice: () => void;
  onToggleRole: () => void;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Close on Escape, scroll, or resize (anchor would go stale).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  if (!mounted) return null;

  const W = 210;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const centerX = anchor.left + anchor.width / 2;
  const left = Math.min(Math.max(centerX - W / 2, 8), vw - W - 8);
  const below = anchor.top < vh * 0.45; // open downward when token is up top
  const pos: React.CSSProperties = below
    ? { top: anchor.bottom + 12, left, width: W }
    : { bottom: vh - anchor.top + 12, left, width: W };
  const caretX = Math.min(Math.max(centerX - left, 18), W - 18);
  const caretStyle: React.CSSProperties = below
    ? { top: -6, left: caretX }
    : { bottom: -6, left: caretX };

  return createPortal(
    <>
      <div className="fixed inset-0 z-[60]" onClick={onClose} aria-hidden="true" />
      <div className="popover fixed z-[61]" style={pos} role="menu">
        <span className="popover-caret" style={caretStyle} aria-hidden="true" />
        <p className="display truncate px-2 pb-1 pt-0.5 text-sm text-ink-faint">{name}</p>
        {isStarter ? (
          <>
            <button className="popover-item" role="menuitem" onClick={onCaptain}>
              <span className="armband-inline">C</span>
              {isCaptain ? "Captain ✓" : "Make captain"}
            </button>
            <button className="popover-item" role="menuitem" onClick={onVice}>
              <span className="armband-inline armband-inline-v">V</span>
              {isVice ? "Vice ✓" : "Make vice"}
            </button>
            <button className="popover-item" role="menuitem" onClick={onToggleRole}>
              ↓ Move to bench
            </button>
          </>
        ) : (
          <>
            <button className="popover-item" role="menuitem" onClick={onToggleRole}>
              ↑ Move to starting XI
            </button>
            <button className="popover-item" role="menuitem" onClick={onUp}>
              Move up
            </button>
            <button className="popover-item" role="menuitem" onClick={onDown}>
              Move down
            </button>
          </>
        )}
        <button className="popover-item text-red" role="menuitem" onClick={onRemove}>
          ✕ Remove
        </button>
      </div>
    </>,
    document.body,
  );
}

function Validation({
  errors,
  isValid,
  empty,
}: {
  errors: { code: string; message: string }[];
  isValid: boolean;
  empty: boolean;
}) {
  if (empty) {
    return (
      <p className="card-2 p-3 text-sm text-ink-dim">
        Tap players in the pool to draft your 15. Then tap a player to set captain and vice.
      </p>
    );
  }
  if (isValid) {
    return (
      <p className="animate-fade rounded-card border border-[#f87d1155] bg-orange-soft p-3 text-sm font-semibold text-orange">
        ✓ Valid squad — ready to save.
      </p>
    );
  }
  return (
    <div className="card-2 p-3">
      <p className="text-sm font-semibold text-[var(--c-amber)]">{errors.length} to fix</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-dim">
        {errors.map((e, i) => (
          <li key={`${e.code}-${i}`}>{e.message}</li>
        ))}
      </ul>
    </div>
  );
}

// ============================================================================
// Pool
// ============================================================================
type SortKey = "price" | "goals" | "assists" | "name";

function PoolPanel({
  priced,
  selectedKeys,
  squadFull,
  remaining,
  clubAtLimit,
  onAdd,
}: {
  priced: { player: FantasyPlayer; key: string; price: number }[];
  selectedKeys: Set<string>;
  squadFull: boolean;
  remaining: number;
  clubAtLimit: (teamId?: string) => boolean;
  onAdd: (p: FantasyPlayer) => void;
}) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("price");
  const [hideUnaffordable, setHideUnaffordable] = useState(false);
  const [hidePicked, setHidePicked] = useState(true);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = priced;
    if (q)
      list = list.filter(
        ({ player }) =>
          player.name.toLowerCase().includes(q) ||
          (player.teamName ?? "").toLowerCase().includes(q),
      );
    if (hidePicked) list = list.filter(({ key }) => !selectedKeys.has(key));
    if (hideUnaffordable)
      list = list.filter(({ key, price }) => selectedKeys.has(key) || price <= remaining);
    return [...list].sort((a, b) => {
      if (sortKey === "name") return a.player.name.localeCompare(b.player.name);
      if (sortKey === "price") return b.price - a.price;
      return (b.player[sortKey] as number) - (a.player[sortKey] as number);
    });
  }, [priced, query, sortKey, hideUnaffordable, hidePicked, selectedKeys, remaining]);

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search player or club…"
        className="input"
      />
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
        {(["price", "goals", "assists", "name"] as SortKey[]).map((k) => (
          <button
            key={k}
            onClick={() => setSortKey(k)}
            className={`pill btn-sm shrink-0 capitalize ${sortKey === k ? "pill-active" : ""}`}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-dim">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={hidePicked}
            onChange={(e) => setHidePicked(e.target.checked)}
            className="accent-[var(--c-secondary)]"
          />
          Hide picked
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={hideUnaffordable}
            onChange={(e) => setHideUnaffordable(e.target.checked)}
            className="accent-[var(--c-secondary)]"
          />
          Hide unaffordable
        </label>
      </div>

      <div className="flex max-h-[64vh] flex-col gap-2 overflow-y-auto pr-1 hide-scrollbar lg:max-h-[72vh]">
        {rows.map(({ player, key, price }) => {
          const selected = selectedKeys.has(key);
          const blocked = !selected && (squadFull || clubAtLimit(player.teamId));
          const reason = selected
            ? "In squad"
            : squadFull
              ? "Squad full"
              : clubAtLimit(player.teamId)
                ? `Max ${MAX_PER_CLUB}/club`
                : "Add";
          return (
            <article
              key={key}
              className={`card flex items-center gap-3 p-2.5 ${selected ? "opacity-55" : ""}`}
            >
              <div className="min-w-0 flex-1">
                <h3 className="display truncate text-base leading-none text-ink">
                  {player.name || "—"}
                </h3>
                <p className="mt-1 truncate text-xs text-ink-dim">
                  {player.teamName || "Free agent"} · {player.goals}G {player.assists}A
                </p>
              </div>
              <span className="display shrink-0 text-lg text-orange">{fmt(price)}</span>
              <button
                onClick={() => onAdd(player)}
                disabled={selected || blocked}
                title={reason}
                className="btn btn-primary btn-sm h-9 w-9 shrink-0 p-0 text-lg"
              >
                {selected ? "✓" : "+"}
              </button>
            </article>
          );
        })}
        {rows.length === 0 && (
          <p className="card p-8 text-center text-sm text-ink-faint">No players match your filters.</p>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Count-up hook (respects reduced motion)
// ============================================================================
function useCountUp(target: number, duration = 320): number {
  const [display, setDisplay] = useState(target);
  const displayRef = useRef(target);
  useEffect(() => {
    displayRef.current = display;
  });
  useEffect(() => {
    if (typeof window === "undefined") {
      setDisplay(target);
      return;
    }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const from = displayRef.current;
    if (reduce || from === target) {
      setDisplay(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (target - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else setDisplay(target);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return display;
}

// ============================================================================
// Pure helpers (unchanged)
// ============================================================================
function initWorking(initial: FantasySquad | null): Working {
  if (!initial) return { picks: {}, captain: null, vice: null };
  const picks: Record<string, PickMeta> = {};
  for (const pk of initial.picks) {
    picks[pk.playerId] = {
      role: pk.role,
      benchOrder: pk.benchOrder,
      purchasePrice: pk.purchasePrice,
    };
  }
  return { picks, captain: initial.captainId, vice: initial.viceCaptainId };
}
function countRole(w: Working, role: PickMeta["role"]): number {
  return Object.values(w.picks).filter((m) => m.role === role).length;
}
function benchOrders(w: Working): number[] {
  return Object.values(w.picks)
    .filter((m) => m.role === "bench")
    .map((m) => m.benchOrder ?? 0);
}
function nextBenchOrder(used: number[]): number {
  for (let i = 1; i <= BENCH_COUNT + 1; i++) if (!used.includes(i)) return i;
  return used.length + 1;
}
function renumberBench(picks: Record<string, PickMeta>): Record<string, PickMeta> {
  const bench = Object.entries(picks)
    .filter(([, m]) => m.role === "bench")
    .sort((a, b) => (a[1].benchOrder ?? 0) - (b[1].benchOrder ?? 0));
  const next = { ...picks };
  bench.forEach(([k, m], i) => {
    next[k] = { ...m, benchOrder: i + 1 };
  });
  return next;
}
function clubCountIn(w: Working, byKey: Map<string, FantasyPlayer>, teamId: string): number {
  return Object.keys(w.picks).filter((k) => byKey.get(k)?.teamId === teamId).length;
}
function ghostPlayer(key: string): FantasyPlayer {
  return {
    playerId: key.startsWith("anon:") ? "" : key,
    name: key.replace(/^anon:/, ""),
    teamId: undefined,
    teamName: undefined,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
  };
}
function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
function cssEscape(s: string): string {
  return s.replace(/["\\]/g, "\\$&");
}
