"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { logInAction } from "@/lib/auth/actions";

export default function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ email: "", password: "" });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await logInAction(form);
      if (res.ok) {
        router.push(next || "/squad");
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-ink-dim">Email</span>
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          autoComplete="email"
          className="input"
          placeholder="you@example.com"
        />
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-ink-dim">
          Password
        </span>
        <input
          type="password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          autoComplete="current-password"
          className="input"
        />
      </label>

      {error && <p className="text-sm font-medium text-red">{error}</p>}

      <button type="submit" disabled={isPending} className="btn btn-primary">
        {isPending ? "Logging in…" : "Log in"}
      </button>

      <p className="text-center text-sm text-ink-faint">
        Need an account?{" "}
        <Link
          href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}
          className="font-semibold text-orange hover:underline"
        >
          Sign up
        </Link>
      </p>
    </form>
  );
}
