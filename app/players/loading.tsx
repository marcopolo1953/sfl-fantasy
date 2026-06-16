export default function PlayersLoading() {
  return (
    <main className="container-app flex max-w-3xl flex-col gap-5 py-6">
      <div className="flex flex-col gap-2">
        <div className="h-3 w-24 animate-pulse rounded bg-surface-2" />
        <div className="h-9 w-64 animate-pulse rounded bg-surface-2" />
      </div>
      <div className="h-11 animate-pulse rounded-xl bg-surface-2" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-card bg-surface" />
        ))}
      </div>
      <p className="text-center text-xs text-ink-faint">
        Assembling the full player pool…
      </p>
    </main>
  );
}
