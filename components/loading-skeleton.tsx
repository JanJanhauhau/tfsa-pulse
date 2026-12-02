/**
 * Skeleton shown while a dashboard route loads (app/loading.tsx and
 * app/holdings/loading.tsx). Pure placeholder shapes — no data.
 */
export default function DashboardSkeleton() {
  return (
    <div
      className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50"
      aria-label="Loading dashboard"
      aria-busy="true"
    >
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <div className="h-9 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
        <div className="mt-6 h-9 w-48 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="mt-2 h-5 w-72 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800"
            />
          ))}
        </div>
        <div className="mt-6 h-56 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        <div className="mt-6 h-36 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        <p className="mt-6 text-center text-sm text-zinc-500">
          Loading your TFSA dashboard…
        </p>
      </main>
    </div>
  );
}
