import { DEMO_HOLDINGS, DEMO_MONTHLY_RETURNS, DEMO_PORTFOLIO } from "@/lib/demo-data";

const fmtCad = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });

export default function Home() {
  const p = DEMO_PORTFOLIO;
  const roomUsedPct = Math.round(
    ((p.contributionRoomTotal - p.contributionRoom) / p.contributionRoomTotal) * 100,
  );
  const outperformance = (p.timeWeightedReturn1y - p.benchmarkReturn1y).toFixed(1);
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

        <header className="mt-6">
          <h1 className="text-3xl font-bold tracking-tight">TFSA Pulse</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">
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
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              +{p.timeWeightedReturn1y}%
            </p>
            <p className="text-sm text-zinc-500">
              XEQT +{p.benchmarkReturn1y}% — you beat it by {outperformance} pts
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm text-zinc-500">Dividends (YTD)</p>
            <p className="mt-1 text-2xl font-bold">{fmtCad(p.dividendsYtd)}</p>
            <p className="text-sm text-zinc-500">Across 4 holdings</p>
          </div>
        </section>

        {/* Return vs XEQT — chart placeholder (real chart lands Day 4) */}
        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">Return vs XEQT — monthly</h2>
          <p className="text-sm text-zinc-500">
            Chart placeholder (Day 4). Bars are monthly returns, %.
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
            <span className="text-emerald-600">■</span> Your TFSA ·{" "}
            <span className="text-zinc-400">■</span> XEQT
          </p>
        </section>

        {/* Contribution room */}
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

        {/* Holdings */}
        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">Holdings</h2>
          <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800">
            {DEMO_HOLDINGS.map((h) => (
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
        </section>

        {/* AI Insights — Day 5 */}
        <section className="mt-6 rounded-xl border border-dashed border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold">AI Insights</h2>
          <p className="text-sm text-zinc-500">
            Coming Day 5: a weekly plain-language insight from the Claude API,
            citing the numbers above. Informational only — no buy/sell advice.
          </p>
        </section>

        <footer className="mt-8 text-center text-xs text-zinc-400">
          TFSA Pulse · Day 1 skeleton · Demo mode · Built against a
          client-style brief (fictional client) at Wytech Consulting Inc.
        </footer>
      </main>
    </div>
  );
}
