/**
 * Password hashing — thin wrapper over **bcryptjs** (a vetted library).
 *
 * We NEVER store plaintext and NEVER implement our own hashing or comparison.
 * Hash with `bcrypt.hash`, verify with `bcrypt.compare` (constant-time).
 *
 * TODO(auth-migration): on moving to the league's Firebase Auth, password
 * handling is owned entirely by Firebase and this module is deleted.
 */

import bcrypt from "bcryptjs";

/** Cost factor — 10 is a sensible default for bcrypt. */
const SALT_ROUNDS = 10;

export async function hashPassword(plaintext: string): Promise<string> {
  return bcrypt.hash(plaintext, SALT_ROUNDS);
}

export async function verifyPassword(
  plaintext: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(plaintext, hash);
}
