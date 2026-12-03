import Nav from "@/components/nav";
import { HoldingsEmpty, HoldingsError } from "@/components/holdings-states";
import { fmtCad, fmtPct } from "@/lib/format";
import { getDemoHoldings } from "@/lib/holdings";
import { DEMO_INSIGHT_LABEL, getWeeklyInsight } from "@/lib/ai";
import {
  isLiveDashboardMode,
  loadLivePortfolioFromEnv,
  type LivePortfolio,
} from "@/lib/live-data";
import {
  benchmarkComparison,
  benchmarkReturn,
  timeWeightedReturn,
} from "@/lib/performance";
import { DEMO_MONTHLY_RETURNS, DEMO_PORTFOLIO } from "@/lib/demo-data";

// This project runs with `cacheComponents: true` (next.config.ts),
// so the `dynamic` segment config is not available (see
// node_modules/next/dist/docs/app/guides/migrating-to-cache-components.md:
// "dynamic = 'force-dynamic'" — remove the config; uncached data
// already runs at request time). The dispatcher below awaits
// `connection()` instead, so the demo/live choice — which reads env
// vars — is decided per request, not baked in at build time.

import { connection } from "next/server";

/**
 * Overview. Demo mode renders the fake portfolio exactly as before;
 * live mode (DEMO_MODE=false + Supabase env vars) renders the real
 * synced portfolio instead — local use only, never the public demo.
 */
export default async function Home() {
  // Wait for the request before deciding the mode: env vars are
  // read at request time, never prerendered from the build env.
  await connection();
  if (isLiveDashboardMode()) {
    return <LiveHome />;
  }
  return <DemoHome />;
}

/** The Day 1–5 demo Overview, unchanged. */
async function DemoHome() {
  const p = DEMO_PORTFOLIO;
  const insight = await getWeeklyInsight();
  const roomUsedPct = Math.round(
    ((p.contributionRoomTotal - p.contributionRoom) / p.contributionRoomTotal) * 100,
  );

  // 1-year headline figures are labelled demo values in demo-data.ts —
  // the demo only has 6 months of monthly returns, so they stay as-is.
  const outperformance1y = (p.timeWeightedReturn1y - p.benchmarkReturn1y).toFixed(1);

  // 6-month returns, computed from the demo monthly series (not hardcoded):
  // portfolio via timeWeightedReturn, XEQT via benchmarkReturn over a
  // price series rebuilt from the monthly XEQT returns (starting at 100).
  // They compound to ~6.54% vs ~4.99% — the 6-month figure, NOT the
  // 9.4% / 7.1% 1-year figures above.
  const portfolio6m = timeWeightedReturn(
    DEMO_MONTHLY_RETURNS.map((m) => m.portfolio / 100),
  );
  const xeqtCloses = DEMO_MONTHLY_RETURNS.reduce<number[]>(
    (closes, m) => {
      closes.push(closes[closes.length - 1] * (1 + m.xeqt / 100));
      return closes;
    },
    [100],
  );
  const xeqt6m = benchmarkReturn(xeqtCloses);
  const comparison6m = benchmarkComparison(portfolio6m, xeqt6m);

  // Holding weights computed via lib/performance.ts (computeWeights).
  const holdings = getDemoHoldings();

  const maxBar = Math.max(
    ...DEMO_MONTHLY_RETURNS.flatMap((m) => [m.portfolio, m.xeqt]),
  );

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        {/* Demo-mode banner — the public site must never show real money */}
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          DEMO DATA — realistic fake numbers for the public demo. No real
          balances. As of {p.asOf}.
        </p>

        <Nav current="/" />

        <header className="mt-6">
          <h1 className="text-3xl font-bold tracking-tight">TFSA Pulse</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-500">
            See how your TFSA is really doing, vs. the market and your
            contribution room.
          </p>
        </header>

        {/* Value + return vs benchmark */}
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm text-zinc-500">Portfolio value</p>
            <p className="mt-1 text-2xl font-bold">{fmtCad(p.totalValue)}</p>
            <p className="text-sm text-zinc-500">
              Contributed {fmtCad(p.totalContributed)}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm text-zinc-500">
              Return (1y, time-weighted)
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              +{p.timeWeightedReturn1y}%
            </p>
            <p className="text-sm text-zinc-500">
              XEQT +{p.benchmarkReturn1y}% — you beat it by {outperformance1y} pts
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm text-zinc-500">Dividends (YTD)</p>
            <p className="mt-1 text-2xl font-bold">{fmtCad(p.dividendsYtd)}</p>
            <p className="text-sm text-zinc-500">
              Across {holdings.length} holdings
            </p>
          </div>
        </section>

        {/* Return vs XEQT — 6-month TWR, computed from the monthly series */}
        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">Return vs XEQT — monthly</h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-500">
            6-month time-weighted return:{" "}
            <span className="font-semibold text-emerald-700">
              +{fmtPct(comparison6m.portfolio)}
            </span>{" "}
            vs XEQT{" "}
            <span className="font-semibold">+{fmtPct(comparison6m.benchmark)}</span>{" "}
            — you beat it by{" "}
            {(comparison6m.outperformance * 100).toFixed(2)} pts over 6 months.
            (1-year figures above are separate demo values.)
          </p>
          <div className="mt-4 flex items-end gap-3" aria-label="Monthly returns chart">
            {DEMO_MONTHLY_RETURNS.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-24 w-full items-end justify-center gap-1">
                  <div
                    className="w-4 rounded-t bg-emerald-500"
                    style={{ height: `${Math.max(4, (m.portfolio / maxBar) * 100)}%` }}
                    title={`Portfolio ${m.month}: ${m.portfolio}%`}
                  />
                  <div
                    className="w-4 rounded-t bg-zinc-400"
                    style={{ height: `${Math.max(4, (m.xeqt / maxBar) * 100)}%` }}
                    title={`XEQT ${m.month}: ${m.xeqt}%`}
                  />
                </div>
                <span className="text-xs text-zinc-500">{m.month}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            <span className="text-emerald-700">■</span> Your TFSA ·{" "}
            <span className="text-zinc-500">■</span> XEQT
          </p>
        </section>

        {/* Contribution room — hand-entered value, per the PRD */}
        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">Contribution room</h2>
          <p className="mt-1 text-2xl font-bold">{fmtCad(p.contributionRoom)} left</p>
          <p className="text-sm text-zinc-500">
            of {fmtCad(p.contributionRoomTotal)} total room · {roomUsedPct}% used
          </p>
          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${roomUsedPct}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-zinc-500">
            Over-contributing costs 1% per month — room is entered by hand
            (CRA has no API).
          </p>
        </section>

        {/* Holdings summary — weights computed via computeWeights */}
        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">Holdings</h2>
          <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800">
            {holdings.map((h) => (
              <li key={h.symbol} className="flex items-center justify-between py-2">
                <div>
                  <p className="font-medium">{h.symbol}</p>
                  <p className="text-sm text-zinc-500">{h.name}</p>
                </div>
                <div className="text-right">
                  <p className="font-medium">{fmtCad(h.value)}</p>
                  <p className="text-sm text-zinc-500">
                    {h.weight}% · +{h.change1y}% (1y)
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <a href="/holdings" className="font-medium text-emerald-700 hover:underline">
              View all holdings →
            </a>
          </p>
        </section>

        {/* AI Insights — weekly insight from lib/ai.ts (Day 5) */}
        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">AI Insights</h2>
          {insight.demo ? (
            <p className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              {DEMO_INSIGHT_LABEL}
            </p>
          ) : insight.source === "error" ? (
            <p className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
              Insight unavailable — showing last-known numbers
            </p>
          ) : null}
          <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {insight.text}
          </p>
          <p className="mt-3 text-sm">
            <a href="/ask" className="font-medium text-emerald-700 hover:underline">
              Ask my portfolio →
            </a>
          </p>
        </section>

        <footer className="mt-8 text-center text-xs text-zinc-500">
          TFSA Pulse · Demo mode · Built against a
          client-style brief (fictional client) at Wytech Consulting Inc.
        </footer>
      </main>
    </div>
  );
}

/**
 * Live Overview — the real synced portfolio, local use only.
 *
 * Honest omissions, documented here (not silently faked):
 *   - No return / benchmark numbers: with a single snapshot there
 *     is no return history, so no TWR is computed. The return card
 *     says so and points at the next sync; the 6-month chart section
 *     is omitted entirely in live mode.
 *   - No AI insight: the canned insight cites demo numbers, and no
 *     Anthropic key exists for a live one. A note says what is
 *     needed instead of showing demo prose as if it were live.
 *   - No 1y change on holdings: the snapshot carries no change_1y
 *     for real positions. Weights and values are real.
 */
async function LiveHome() {
  let portfolio: LivePortfolio | null;
  try {
    portfolio = await loadLivePortfolioFromEnv();
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Live data failed to load.";
    return (
      <LiveShell asOf={null}>
        <HoldingsError message={message} />
      </LiveShell>
    );
  }
  if (!portfolio) {
    return (
      <LiveShell asOf={null}>
        <div className="mt-6">
          <HoldingsEmpty note="No synced holdings yet — run npm run sync in the project, then reload this page." />
        </div>
      </LiveShell>
    );
  }

  const roomUsedPct = Math.round(
    ((portfolio.roomTotal - portfolio.roomLeft) / portfolio.roomTotal) * 100,
  );

  return (
    <LiveShell asOf={portfolio.asOf}>
      <header className="mt-6">
        <h1 className="text-3xl font-bold tracking-tight">TFSA Pulse</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-500">
          See how your TFSA is really doing, vs. the market and your
          contribution room.
        </p>
        <p className="mt-1 text-sm text-zinc-500">
          Account: {portfolio.accountNickname}
        </p>
      </header>

      {/* Value + return (unavailable) + dividends */}
      <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm text-zinc-500">Portfolio value</p>
          <p className="mt-1 text-2xl font-bold">
            {fmtCad(portfolio.totalValue)}
          </p>
          <p className="text-sm text-zinc-500">
            Contributed {fmtCad(portfolio.totalContributed)}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm text-zinc-500">
            Return (time-weighted)
          </p>
          <p className="mt-1 text-2xl font-bold">Not yet available</p>
          <p className="text-sm text-zinc-500">
            {portfolio.hasPriorSnapshot
              ? "A second snapshot is in, but the return comparison isn't built yet."
              : "Return history starts after a second sync — run npm run sync again on another day and the comparison appears here."}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm text-zinc-500">Dividends (YTD)</p>
          <p className="mt-1 text-2xl font-bold">
            {fmtCad(portfolio.dividendsYtd)}
          </p>
          <p className="text-sm text-zinc-500">
            Across {portfolio.holdings.length} holdings
          </p>
        </div>
      </section>

      {/* Contribution room — hand-entered values, per the PRD */}
      <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-lg font-semibold">Contribution room</h2>
        <p className="mt-1 text-2xl font-bold">
          {fmtCad(portfolio.roomLeft)} left
        </p>
        <p className="text-sm text-zinc-500">
          of {fmtCad(portfolio.roomTotal)} total room · {roomUsedPct}% used
        </p>
        <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
          <div
            className="h-full rounded-full bg-emerald-500"
            style={{ width: `${roomUsedPct}%` }}
          />
        </div>
        <p className="mt-2 text-sm text-zinc-500">
          Over-contributing costs 1% per month — room is entered by hand
          (CRA has no API).
        </p>
      </section>

      {/* Holdings summary — weights and values are real; no 1y change exists for real positions */}
      <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-lg font-semibold">Holdings</h2>
        <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800">
          {portfolio.holdings.map((h) => (
            <li key={h.symbol} className="flex items-center justify-between py-2">
              <div>
                <p className="font-medium">{h.symbol}</p>
                <p className="text-sm text-zinc-500">{h.name}</p>
              </div>
              <div className="text-right">
                <p className="font-medium">{fmtCad(h.valueCad)}</p>
                <p className="text-sm text-zinc-500">
                  {h.weight}% of portfolio
                </p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">
          <a href="/holdings" className="font-medium text-emerald-700 hover:underline">
            View all holdings →
          </a>
        </p>
      </section>

      {/* AI Insights — omitted in live mode (see the comment above) */}
      <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-lg font-semibold">AI Insights</h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-500">
          AI insight needs an Anthropic API key — add ANTHROPIC_API_KEY to
          .env.local. Until then, this page shows your numbers without the
          AI summary.
        </p>
      </section>
    </LiveShell>
  );
}

/** Shared shell for the live Overview: live banner + nav + footer. */
function LiveShell({
  children,
  asOf,
}: {
  children: React.ReactNode;
  asOf: string | null;
}) {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200">
          LIVE DATA — your real synced portfolio, local only. Never share
          this screen publicly.
          {asOf ? ` As of ${asOf}.` : ""}
        </p>
        <Nav current="/" />
        {children}
        <footer className="mt-8 text-center text-xs text-zinc-500">
          TFSA Pulse · Live data — local only
        </footer>
      </main>
    </div>
  );
}
