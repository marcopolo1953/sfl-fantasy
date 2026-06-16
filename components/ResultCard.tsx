import type { ApiResult } from "@/lib/sfleague/api";

type Props = {
  title: string;
  endpoint: string;
  result: ApiResult<unknown>;
};

/**
 * Dev-only presentation of a single adapter call. Renders the normalized
 * result (success or typed error) as pretty-printed JSON so the API can be
 * verified before any real UI is built.
 */
export default function ResultCard({ title, endpoint, result }: Props) {
  const ok = result.success;
  return (
    <section className="rounded-lg border border-neutral-200 dark:border-neutral-800">
      <header className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div>
          <h2 className="font-semibold">{title}</h2>
          <code className="text-xs text-neutral-500">{endpoint}</code>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
            ok
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
              : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
          }`}
        >
          {ok ? "success" : `error: ${result.error}`}
        </span>
      </header>
      <pre className="overflow-x-auto px-4 py-3 text-xs leading-relaxed">
        {JSON.stringify(result, null, 2)}
      </pre>
    </section>
  );
}
