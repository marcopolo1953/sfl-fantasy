"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logOutAction } from "@/lib/auth/actions";

/**
 * Auth state in the header. Path-aware so login/logout return you to the page
 * you were on.
 */
export default function AuthControls({
  user,
}: {
  user: { displayName: string; sflTeamName?: string } | null;
}) {
  const pathname = usePathname() || "/";

  if (!user) {
    const next = encodeURIComponent(pathname);
    return (
      <div className="flex items-center gap-2">
        <Link
          href={`/login?next=${next}`}
          className="btn btn-ghost btn-sm hidden sm:inline-flex"
        >
          Log in
        </Link>
        <Link href={`/signup?next=${next}`} className="btn btn-primary btn-sm">
          Sign up
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <span className="hidden text-right leading-tight sm:block">
        <span className="block text-sm font-semibold text-ink">
          {user.displayName}
        </span>
        {user.sflTeamName && (
          <span className="block text-[0.66rem] text-ink-faint">
            {user.sflTeamName}
          </span>
        )}
      </span>
      <form action={logOutAction}>
        <input type="hidden" name="redirectTo" value={pathname} />
        <button type="submit" className="btn btn-ghost btn-sm">
          Log out
        </button>
      </form>
    </div>
  );
}
