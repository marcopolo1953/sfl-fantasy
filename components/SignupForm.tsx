"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { signUpAction, type AuthResult } from "@/lib/auth/actions";

type TeamOption = { teamId: string; teamName: string };

export default function SignupForm({
  teams,
  next,
}: {
  teams: TeamOption[];
  next?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<{ field?: string; message: string } | null>(
    null,
  );
  const [form, setForm] = useState({
    email: "",
    password: "",
    displayName: "",
    sflTeamId: "",
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const team = teams.find((t) => t.teamId === form.sflTeamId);
    startTransition(async () => {
      const res: AuthResult = await signUpAction({
        email: form.email,
        password: form.password,
        displayName: form.displayName,
        sflTeamId: form.sflTeamId,
        sflTeamName: team?.teamName ?? "",
      });
      if (res.ok) {
        router.push(next || "/squad");
        router.refresh();
      } else {
        setError({ field: res.field, message: res.error });
      }
    });
  }

  const fieldErr = (f: string) =>
    error?.field === f ? (
      <p className="mt-1 text-xs font-medium text-red">{error.message}</p>
    ) : null;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Display name">
        <input
          type="text"
          value={form.displayName}
          onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          autoComplete="nickname"
          className="input"
          placeholder="e.g. Alex V."
        />
        {fieldErr("displayName")}
      </Field>

      <Field label="Email">
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          autoComplete="email"
          className="input"
          placeholder="you@example.com"
        />
        {fieldErr("email")}
      </Field>

      <Field label="Password">
        <input
          type="password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          autoComplete="new-password"
          className="input"
          placeholder="At least 8 characters"
        />
        {fieldErr("password")}
      </Field>

      <Field label="Your SFL club">
        <select
          value={form.sflTeamId}
          onChange={(e) => setForm({ ...form, sflTeamId: e.target.value })}
          className="input"
        >
          <option value="">Select your club…</option>
          {teams.map((t) => (
            <option key={t.teamId} value={t.teamId}>
              {t.teamName}
            </option>
          ))}
        </select>
        {fieldErr("sflTeam")}
        <p className="mt-1 text-xs text-ink-faint">
          You'll be ranked in this club's private league.
        </p>
      </Field>

      {error && !error.field && (
        <p className="text-sm font-medium text-red">{error.message}</p>
      )}

      <button type="submit" disabled={isPending} className="btn btn-primary">
        {isPending ? "Creating account…" : "Create account"}
      </button>

      <p className="text-center text-sm text-ink-faint">
        Already have an account?{" "}
        <Link
          href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
          className="font-semibold text-orange hover:underline"
        >
          Log in
        </Link>
      </p>
    </form>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-ink-dim">
        {label}
      </span>
      {children}
    </label>
  );
}
