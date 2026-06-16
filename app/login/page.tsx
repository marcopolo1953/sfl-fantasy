import { redirect } from "next/navigation";
import Crest from "@/components/Crest";
import LoginForm from "@/components/LoginForm";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  if (await getCurrentUser()) redirect(safeNext(next));

  return (
    <main className="container-app flex max-w-md flex-col gap-6 py-10">
      <header className="flex flex-col items-center gap-3 text-center">
        <Crest size={56} />
        <div>
          <p className="eyebrow">Welcome back</p>
          <h1 className="display mt-1 text-4xl text-ink">Log in</h1>
        </div>
        <p className="text-sm text-ink-dim">Manage your squad and predictions.</p>
      </header>
      <div className="card p-5">
        <LoginForm next={safeNext(next)} />
      </div>
    </main>
  );
}

function safeNext(next?: string): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/squad";
}
