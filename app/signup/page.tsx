import { redirect } from "next/navigation";
import Crest from "@/components/Crest";
import SignupForm from "@/components/SignupForm";
import { getCurrentUser } from "@/lib/auth/session";
import { deriveTeams, getPlayerPool } from "@/lib/fantasy/playerPool";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  if (await getCurrentUser()) redirect(safeNext(next));

  const pool = await getPlayerPool("7");
  const teams = pool.success
    ? deriveTeams(pool.data.players).map((t) => ({
        teamId: t.teamId,
        teamName: t.teamName,
      }))
    : [];

  return (
    <main className="container-app flex max-w-md flex-col gap-6 py-10">
      <header className="flex flex-col items-center gap-3 text-center">
        <Crest size={56} />
        <div>
          <p className="eyebrow">Student Football League · Fantasy</p>
          <h1 className="display mt-1 text-4xl text-ink">Join the league</h1>
        </div>
        <p className="text-sm text-ink-dim">
          Pick your real club, draft a squad, climb the table.
        </p>
      </header>
      <div className="card p-5">
        <SignupForm teams={teams} next={safeNext(next)} />
      </div>
    </main>
  );
}

function safeNext(next?: string): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/squad";
}
