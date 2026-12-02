// Demo-mode data for TFSA Pulse.
// FAKE numbers for the public demo only. No real balances, no real account.
// Real data is loaded from Postgres (via the sync job) when DEMO_MODE=false.

export type DemoHolding = {
  symbol: string;
  name: string;
  value: number;
  weight: number; // percent of portfolio
  change1y: number; // percent, 1-year return
};

export const DEMO_PORTFOLIO = {
  totalValue: 18420.55,
  totalContributed: 15000,
  // Time-weighted return, 1 year — hand-checked placeholder until lib/performance.ts lands (Day 3)
  timeWeightedReturn1y: 9.4,
  benchmarkReturn1y: 7.1, // XEQT, 1 year
  dividendsYtd: 312.4,
  contributionRoom: 12500,
  contributionRoomTotal: 95000,
  currency: "CAD",
  asOf: "2026-12-01",
};

export const DEMO_HOLDINGS: DemoHolding[] = [
  { symbol: "XEQT", name: "iShares Core Equity ETF", value: 7368.22, weight: 40, change1y: 8.2 },
  { symbol: "NVDA", name: "NVIDIA Corp.", value: 4605.14, weight: 25, change1y: 21.5 },
  { symbol: "MSFT", name: "Microsoft Corp.", value: 3684.11, weight: 20, change1y: 12.8 },
  { symbol: "QQC", name: "Invesco NASDAQ 100 ETF", value: 2763.08, weight: 15, change1y: 14.3 },
];

// Monthly portfolio vs XEQT return (%) — fake, for the chart placeholder.
export const DEMO_MONTHLY_RETURNS = [
  { month: "Jan", portfolio: 1.2, xeqt: 0.9 },
  { month: "Feb", portfolio: -0.8, xeqt: -0.5 },
  { month: "Mar", portfolio: 2.1, xeqt: 1.4 },
  { month: "Apr", portfolio: 1.5, xeqt: 1.1 },
  { month: "May", portfolio: 0.6, xeqt: 0.8 },
  { month: "Jun", portfolio: 1.8, xeqt: 1.2 },
];
