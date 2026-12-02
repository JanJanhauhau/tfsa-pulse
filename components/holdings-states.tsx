import Link from "next/link";

/**
 * Empty state — rendered when the holdings list is empty.
 * `note` overrides the default explainer (live mode uses it to say
 * no holdings have been synced yet, instead of mentioning demo data).
 */
export function HoldingsEmpty({ note }: { note?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-center dark:border-zinc-700 dark:bg-zinc-900">
      <p className="text-lg font-semibold">No holdings yet</p>
      <p className="mt-1 text-sm text-zinc-500">
        {note ??
          "This TFSA has no holdings to show. Once a sync runs (or demo data is loaded), your holdings will appear here."}
      </p>
      <Link
        href="/holdings"
        className="mt-4 inline-block rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
      >
        Reload holdings
      </Link>
    </div>
  );
}

/** Error state — rendered when holdings fail to load. */
export function HoldingsError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-300 bg-red-50 p-6 dark:border-red-800 dark:bg-red-950"
    >
      <p className="text-lg font-semibold text-red-800 dark:text-red-200">
        Couldn&apos;t load holdings
      </p>
      <p className="mt-1 text-sm text-red-700 dark:text-red-300">{message}</p>
      <p className="mt-1 text-sm text-red-700 dark:text-red-300">
        Your money is unaffected — this is a display problem. Try again, or
        check back after the next sync.
      </p>
      <Link
        href="/holdings"
        className="mt-4 inline-block rounded-lg bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800"
      >
        Try again
      </Link>
    </div>
  );
}
