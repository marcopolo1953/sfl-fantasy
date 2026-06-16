import Link from "next/link";
import AuthControls from "@/components/AuthControls";
import Crest from "@/components/Crest";
import { getCurrentUser } from "@/lib/auth/session";

export default async function SiteHeader() {
  const user = await getCurrentUser();

  return (
    <header className="sticky top-0 z-50 border-b border-edge bg-[#03152de6] backdrop-blur">
      <div className="container-app flex h-16 items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5">
          <Crest size={34} />
          <span className="leading-none">
            <span className="display block text-lg text-ink">SFL Fantasy</span>
            <span className="text-[0.62rem] uppercase tracking-[0.2em] text-ink-faint">
              Student Football League
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {[
            ["/squad", "Squad"],
            ["/predictions", "Predictions"],
            ["/leaderboard", "Leaderboard"],
            ["/players", "Players"],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-ink-dim transition hover:bg-surface hover:text-ink"
            >
              {label}
            </Link>
          ))}
        </nav>

        <AuthControls
          user={
            user
              ? {
                  displayName: user.displayName ?? user.email ?? "Manager",
                  sflTeamName: user.sflTeamName,
                }
              : null
          }
        />
      </div>
    </header>
  );
}
