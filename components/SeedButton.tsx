"use client";

import { useState, useTransition } from "react";
import { seedDevDataAction } from "@/app/leaderboard/actions";

/**
 * DEV-ONLY control to populate the leaderboard with fake users. Only rendered
 * when ENABLE_DEV_SEED is set (the page decides). The action re-checks the flag
 * server-side, so this can't be abused.
 */
export default function SeedButton() {
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="card-2 flex flex-wrap items-center gap-3 p-3 text-xs">
      <span className="rounded bg-[#ffc23c22] px-2 py-1 font-semibold uppercase tracking-wide text-[var(--c-amber)]">
        Dev
      </span>
      <button
        onClick={() =>
          startTransition(async () => {
            const res = await seedDevDataAction();
            setMsg(res.message);
          })
        }
        disabled={isPending}
        className="btn btn-ghost btn-sm"
      >
        {isPending ? "Seeding…" : "Seed fake users"}
      </button>
      {msg && <span className="text-ink-dim">{msg}</span>}
    </div>
  );
}
