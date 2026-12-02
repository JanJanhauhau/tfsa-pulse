import Link from "next/link";
import Nav from "@/components/nav";
import { HoldingsEmpty, HoldingsError } from "@/components/holdings-states";
import { fmtCad } from "@/lib/format";
import { loadDemoHoldings } from "@/lib/holdings";
import { DEMO_PORTFOLIO } from "@/lib/demo-data";
import {
  isLiveDashboardMode,
  loadLivePortfolioFromEnv,
  type LivePortfolio,
} from "@/lib/live-data";

// This project runs with `cacheComponents: true` (next.config.ts),
// so the `dynamic` segment config is not available (see
// node_modules/next/dist/docs/app/guides/migrating-to-cache-components.md:
// "dynamic = 'force-dynamic'" — remove the config; uncached data
// already runs at request time). The dispatcher below awaits
// `connection()` instead, so the demo/live choice — which reads env
// vars — is decided per request, not baked in at build time.

import { connection } from "next/server";

/**
 * Holdings page. Demo mode renders the fake holdings exactly as
 * before (including the ?demo=empty / ?demo=error simulations);
 * live mode renders the real synced holdings — local use only.
 */
export default async function HoldingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // Wait for the request before deciding the mode: env vars are
  // read at request time, never prerendered from the build env.
  await connection();
  if (isLiveDashboardMode()) {
    return <LiveHoldingsPage />;
  }
  return <DemoHoldingsPage searchParams={searchParams} />;
}

/** The Day 4 demo Holdings page, unchanged. */
async function DemoHoldingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // `searchParams` is a Promise in Next.js 16 — await it (see
  // node_modules/next/dist/docs/app/api-reference/file-conventions/page.md).
  //
  // The `demo` param is a demo-only simulation switch for the page states:
  //   ?demo=empty — empty state   ?demo=error — error state
  // Live mode ignores it and surfaces genuine load failures instead.
  const params = await searchParams;
  const p = DEMO_PORTFOLIO;

  let holdings;
  try {
    holdings = loadDemoHoldings(params.demo);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Holdings failed to load.";
    return (
      <HoldingsShell>
        <HoldingsError message={message} />
      </HoldingsShell>
    );
  }

  const totalValue = holdings.reduce((acc, h) => acc + h.value, 0);
  const totalWeight = holdings.reduce((acc, h) => acc + h.weight, 0);

  return (
    <HoldingsShell>
      <header className="mt-6">
        <h1 className="text-3xl font-bold tracking-tight">Holdings</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {holdings.length} holdings · {fmtCad(totalValue)} total · as of{" "}
          {p.asOf}
        </p>
      </header>

      {holdings.length === 0 ? (
        <div className="mt-6">
          <HoldingsEmpty />
        </div>
      ) : (
        <>
          {/* Table on sm+ screens */}
          <section className="mt-6 hidden overflow-hidden rounded-xl border border-zinc-200 bg-white sm:block dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
                  <th scope="col" className="px-4 py-3 font-medium">
                    Holding
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Value (CAD)
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Weight
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    1y change
                  </th>
                </tr>
              </thead>
              <tbody>
                {holdings.map((h) => (
                  <tr
                    key={h.symbol}
                    className="border-b border-zinc-100 last:border-0 dark:border-zinc-800"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium">{h.symbol}</p>
                      <p className="text-zinc-500">{h.name}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {fmtCad(h.value)}
                    </td>
                    <td className="px-4 py-3 text-right">{h.weight}%</td>
                    <td className="px-4 py-3 text-right text-emerald-600">
                      +{h.change1y}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-zinc-200 font-semibold dark:border-zinc-800">
                  <td className="px-4 py-3">Total</td>
                  <td className="px-4 py-3 text-right">{fmtCad(totalValue)}</td>
                  <td className="px-4 py-3 text-right">{totalWeight}%</td>
                  <td className="px-4 py-3 text-right">—</td>
                </tr>
              </tfoot>
            </table>
          </section>

          {/* Stacked cards on phones (< sm) — no horizontal scrolling */}
          <section className="mt-6 space-y-3 sm:hidden" aria-label="Holdings list">
            {holdings.map((h) => (
              <article
                key={h.symbol}
                className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold">{h.symbol}</p>
                  <p className="font-semibold">{fmtCad(h.value)}</p>
                </div>
                <p className="text-sm text-zinc-500">{h.name}</p>
                <p className="mt-1 text-sm text-zinc-500">
                  {h.weight}% of portfolio ·{" "}
                  <span className="text-emerald-600">+{h.change1y}% (1y)</span>
                </p>
              </article>
            ))}
            <div className="flex items-baseline justify-between rounded-xl border border-zinc-200 bg-zinc-100 px-4 py-3 font-semibold dark:border-zinc-800 dark:bg-zinc-800">
              <span>Total</span>
              <span>
                {fmtCad(totalValue)} · {totalWeight}%
              </span>
            </div>
          </section>
        </>
      )}

      {/* Demo-only state simulations — clearly labelled, demo mode only */}
      <p className="mt-6 text-xs text-zinc-500">
        Demo only — preview this page&apos;s states:{" "}
        <Link href="/holdings?demo=empty" className="text-emerald-600 hover:underline">
          empty state
        </Link>{" "}
        ·{" "}
        <Link href="/holdings?demo=error" className="text-emerald-600 hover:underline">
          error state
        </Link>
      </p>
    </HoldingsShell>
  );
}

/** Shared shell: banner + nav + footer, so the error branch matches the page. */
function HoldingsShell({
  children,
  live,
}: {
  children: React.ReactNode;
  live?: boolean;
}) {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        {live ? (
          <p className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200">
            LIVE DATA — your real synced portfolio, local only. Never share
            this screen publicly.
          </p>
        ) : (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
            DEMO DATA — realistic fake numbers for the public demo. No real
            balances. As of {DEMO_PORTFOLIO.asOf}.
          </p>
        )}
        <Nav current="/holdings" />
        {children}
        <footer className="mt-8 text-center text-xs text-zinc-400">
          {live
            ? "TFSA Pulse · Live data — local only"
            : "TFSA Pulse · Day 4 dashboard UI · Demo mode · Built against a client-style brief (fictional client) at Wytech Consulting Inc."}
        </footer>
      </main>
    </div>
  );
}

/**
 * Live Holdings page — the real synced holdings, local use only.
 * No 1y change column values: the snapshot carries no change_1y for
 * real positions, so the column shows "—" instead of an invented
 * number. The ?demo= simulation links are demo-only and omitted.
 */
async function LiveHoldingsPage() {
  let portfolio: LivePortfolio | null;
  try {
    portfolio = await loadLivePortfolioFromEnv();
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Live data failed to load.";
    return (
      <HoldingsShell live>
        <HoldingsError message={message} />
      </HoldingsShell>
    );
  }
  if (!portfolio) {
    return (
      <HoldingsShell live>
        <div className="mt-6">
          <HoldingsEmpty note="No synced holdings yet — run npm run sync in the project, then reload this page." />
        </div>
      </HoldingsShell>
    );
  }

  const holdings = portfolio.holdings;
  const totalValue = portfolio.totalValue;
  const totalWeight = holdings.reduce((acc, h) => acc + h.weight, 0);

  return (
    <HoldingsShell live>
      <header className="mt-6">
        <h1 className="text-3xl font-bold tracking-tight">Holdings</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {holdings.length} holdings · {fmtCad(totalValue)} total · as of{" "}
          {portfolio.asOf}
        </p>
        <p className="mt-1 text-sm text-zinc-500">
          Account: {portfolio.accountNickname}
        </p>
      </header>

      {/* Table on sm+ screens */}
      <section className="mt-6 hidden overflow-hidden rounded-xl border border-zinc-200 bg-white sm:block dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
              <th scope="col" className="px-4 py-3 font-medium">
                Holding
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Value (CAD)
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Weight
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                1y change
              </th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <tr
                key={h.symbol}
                className="border-b border-zinc-100 last:border-0 dark:border-zinc-800"
              >
                <td className="px-4 py-3">
                  <p className="font-medium">{h.symbol}</p>
                  <p className="text-zinc-500">{h.name}</p>
                </td>
                <td className="px-4 py-3 text-right font-medium">
                  {fmtCad(h.valueCad)}
                </td>
                <td className="px-4 py-3 text-right">{h.weight}%</td>
                <td className="px-4 py-3 text-right">—</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-zinc-200 font-semibold dark:border-zinc-800">
              <td className="px-4 py-3">Total</td>
              <td className="px-4 py-3 text-right">{fmtCad(totalValue)}</td>
              <td className="px-4 py-3 text-right">{totalWeight}%</td>
              <td className="px-4 py-3 text-right">—</td>
            </tr>
          </tfoot>
        </table>
      </section>

      {/* Stacked cards on phones (< sm) — no horizontal scrolling */}
      <section className="mt-6 space-y-3 sm:hidden" aria-label="Holdings list">
        {holdings.map((h) => (
          <article
            key={h.symbol}
            className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">{h.symbol}</p>
              <p className="font-semibold">{fmtCad(h.valueCad)}</p>
            </div>
            <p className="text-sm text-zinc-500">{h.name}</p>
            <p className="mt-1 text-sm text-zinc-500">
              {h.weight}% of portfolio
            </p>
          </article>
        ))}
        <div className="flex items-baseline justify-between rounded-xl border border-zinc-200 bg-zinc-100 px-4 py-3 font-semibold dark:border-zinc-800 dark:bg-zinc-800">
          <span>Total</span>
          <span>
            {fmtCad(totalValue)} · {totalWeight}%
          </span>
        </div>
      </section>
    </HoldingsShell>
  );
}
