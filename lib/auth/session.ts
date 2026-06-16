/**
 * Session management (standalone auth)
 * ============================================================================
 *
 * Sessions use **iron-session** — a vetted library that stores a signed +
 * encrypted (sealed) cookie. We do NOT invent our own session tokens.
 *
 * The cookie holds only the user id; the full, authoritative user is loaded
 * from the store per request. The password hash is NEVER put in the session
 * and NEVER sent to the client.
 *
 * TODO(auth-migration): on moving to the league's shared Firebase Auth, this
 * whole module is replaced by the Firebase session/ID-token mechanism. The rest
 * of the app only depends on `getCurrentUser()` returning a `FantasyUser`, so
 * swapping the implementation here is the seam.
 */

import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { getStore, type FantasyUser } from "@/lib/fantasy/store";

export type SessionData = {
  userId?: string;
};

/**
 * The 32+ char secret that seals the cookie. MUST be set via the
 * `SESSION_PASSWORD` env var in production. The dev fallback is intentionally
 * obvious and must not be used for anything real.
 */
const SESSION_PASSWORD =
  process.env.SESSION_PASSWORD ??
  "dev-only-insecure-session-password-change-me-please-32+chars";

export const sessionOptions: SessionOptions = {
  password: SESSION_PASSWORD,
  cookieName: "sfl_fantasy_session",
  cookieOptions: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  },
};

/**
 * Get the current session. Reading works anywhere; mutating + `save()` only
 * works inside a Server Action or Route Handler (where cookies are writable).
 */
export async function getSession() {
  return getIronSession<SessionData>(await cookies(), sessionOptions);
}

/** The currently logged-in user (full record from the store), or null. */
export async function getCurrentUser(): Promise<FantasyUser | null> {
  const session = await getSession();
  if (!session.userId) return null;
  return getStore().getUser(session.userId);
}
