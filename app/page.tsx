import Link from "next/link";
import Crest from "@/components/Crest";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();

  return (
    <main className="container-app flex flex-col gap-8 py-8">
      <section className="card relative overflow-hidden p-7 sm:p-10">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-30 blur-2xl"
          style={{ background: "var(--c-secondary)" }}
        />
        <div className="relative flex flex-col gap-5">
          <div className="flex items-center gap-2">
            <Crest size={30} />
            <span className="eyebrow">Amsterdam · Amateur League</span>
          </div>
          <h1 className="display max-w-2xl text-[2.35rem] leading-[0.95] text-ink sm:text-7xl">
            Build your squad.
            <br />
            <span className="text-orange">Rule your club.</span>
          </h1>
          <p className="max-w-md text-base text-ink-dim">
            Fantasy football built on the real Student Football League. Draft 15
            players within budget, predict the fixtures, and climb your club's
            private table.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href={user ? "/squad" : "/signup"} className="btn btn-primary">
              {user ? "Go to your squad" : "Create your team"}
            </Link>
            <Link href="/leaderboard" className="btn btn-ghost">
              View leaderboard
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          ["01", "Draft", "15 players, 100 credits, max 3 per club. Prices track real form."],
          ["02", "Score", "Real goals, assists and cards become points. Captain scores double."],
          ["03", "Predict", "Call the scorelines each matchday for bonus points."],
        ].map(([n, t, d]) => (
          <div key={n} className="card p-5">
            <div className="display text-2xl text-orange">{n}</div>
            <h3 className="display mt-2 text-xl text-ink">{t}</h3>
            <p className="mt-1 text-sm text-ink-dim">{d}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
