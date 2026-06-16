"use server";

import { redirect } from "next/navigation";
import { getStore } from "@/lib/fantasy/store";
import { hashPassword, verifyPassword } from "./password";
import { getSession } from "./session";

export type AuthResult =
  | { ok: true }
  | { ok: false; error: string; field?: "email" | "password" | "displayName" | "sflTeam" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

export type SignUpInput = {
  email: string;
  password: string;
  displayName: string;
  sflTeamId: string;
  sflTeamName: string;
};

/**
 * Create an account, hash the password (bcrypt), and start a session.
 * NOTE: passwords are never logged and never stored in plaintext.
 */
export async function signUpAction(input: SignUpInput): Promise<AuthResult> {
  const email = (input.email ?? "").trim().toLowerCase();
  const displayName = (input.displayName ?? "").trim();
  const password = input.password ?? "";

  // --- Validation ---
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: "Enter a valid email address.", field: "email" };
  }
  if (password.length < MIN_PASSWORD) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_PASSWORD} characters.`,
      field: "password",
    };
  }
  if (displayName.length < 2) {
    return { ok: false, error: "Enter a display name.", field: "displayName" };
  }
  if (!input.sflTeamId) {
    return { ok: false, error: "Pick your SFL club.", field: "sflTeam" };
  }

  const store = getStore();
  if (await store.getUserByEmail(email)) {
    return {
      ok: false,
      error: "An account with that email already exists.",
      field: "email",
    };
  }

  // Hash with a vetted library — never store plaintext.
  const passwordHash = await hashPassword(password);
  const user = await store.createUser({
    email,
    passwordHash,
    displayName,
    sflTeamId: input.sflTeamId,
    sflTeamName: input.sflTeamName,
  });

  const session = await getSession();
  session.userId = user.id;
  await session.save();

  return { ok: true };
}

/** Verify credentials (bcrypt compare) and start a session. */
export async function logInAction(input: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  const email = (input.email ?? "").trim().toLowerCase();
  const password = input.password ?? "";

  if (!EMAIL_RE.test(email) || password.length === 0) {
    return { ok: false, error: "Enter your email and password." };
  }

  const store = getStore();
  const user = await store.getUserByEmail(email);

  // Generic failure message (don't reveal whether the email exists). Still run a
  // compare against a dummy-ish hash path only if user exists; bcrypt.compare is
  // constant-time for the actual check.
  if (!user || !user.passwordHash) {
    return { ok: false, error: "Invalid email or password." };
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return { ok: false, error: "Invalid email or password." };
  }

  const session = await getSession();
  session.userId = user.id;
  await session.save();

  return { ok: true };
}

/** Destroy the session and return to the page the user was on. */
export async function logOutAction(formData?: FormData): Promise<void> {
  const session = await getSession();
  session.destroy();
  const to = safePath(formData?.get("redirectTo"));
  redirect(to);
}

/** Only allow same-site relative redirects (no open-redirects). */
function safePath(value: FormDataEntryValue | null | undefined): string {
  if (typeof value === "string" && value.startsWith("/") && !value.startsWith("//")) {
    return value;
  }
  return "/";
}
