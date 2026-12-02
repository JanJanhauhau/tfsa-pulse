// Seed script — DEMO DATA ONLY (Day 2).
// Builds the fake portfolio from lib/demo-data.ts into INSERT statements
// for the Day 2 schema (supabase/migrations/0001_init.sql).
//
//   npm run seed                print the INSERTs to stdout (dry run)
//   npm run seed -- --write seed-demo.sql
//                               write them to seed-demo.sql instead
//
// This script NEVER touches real money: it reads only the fake demo data,
// refuses to run when DEMO_MODE=false, and has no database client — the
// INSERTs are applied later, once the Supabase project exists (Day 1 item
// still open). Nothing here reads a brokerage account or a secret.
//
// Invariants checked before any SQL is printed (fail loudly if broken):
//   - holding values sum to the portfolio total ($18,420.55)
//   - holding weights sum to 100
//   - contribution transactions sum to total contributed ($15,000)
//   - dividend transactions sum to dividends year-to-date ($312.40)
//   - benchmark closes compound exactly from the monthly XEQT returns

import { writeFileSync } from "node:fs";
import { loadEnvFile } from "../lib/env.ts";
import {
  DEMO_HOLDINGS,
  DEMO_MONTHLY_RETURNS,
  DEMO_PORTFOLIO,
} from "../lib/demo-data.ts";
import type {
  AccountRow,
  BenchmarkRow,
  FxRateRow,
  HoldingSnapshotRow,
  TransactionRow,
} from "../lib/schema.ts";

loadEnvFile();

if (process.env.DEMO_MODE === "false") {
  console.error(
    "Refusing to run: DEMO_MODE=false, but this script only ever seeds " +
      "FAKE demo data. Run the SnapTrade sync (scripts/sync-snaptrade.ts) " +
      "for real data instead.",
  );
  process.exit(1);
}

// A fixed, obviously fake UUID so all seeded rows link to one demo account.
const DEMO_ACCOUNT_ID = "00000000-0000-4000-8000-000000000001";
const SNAPSHOT_DATE = DEMO_PORTFOLIO.asOf; // 2026-12-01

// Placeholder demo FX rate until Day 3 pulls real Bank of Canada rates.
const DEMO_USD_CAD_RATE = 1.426;

// ---------------------------------------------------------------------------
// Build the rows
// ---------------------------------------------------------------------------

const account: AccountRow = {
  snaptrade_account_id: null,
  provider: "demo",
  nickname: "Demo TFSA",
  currency: "CAD",
  contribution_room_total: DEMO_PORTFOLIO.contributionRoomTotal,
  is_demo: true,
};

const holdings: HoldingSnapshotRow[] = DEMO_HOLDINGS.map((h) => ({
  account_id: DEMO_ACCOUNT_ID,
  snapshot_date: SNAPSHOT_DATE,
  symbol: h.symbol,
  name: h.name,
  shares: null, // demo data has values, not share counts
  price: null,
  value: h.value,
  currency: "CAD",
  value_cad: h.value,
  weight: h.weight,
  change_1y: h.change1y,
}));

// Demo transactions, kept consistent with the portfolio totals.
// Contributions sum to totalContributed; dividends sum to dividendsYtd.
// (Buys/sells come from SnapTrade in real mode — Day 2 sync skeleton.)
const transactions: TransactionRow[] = [
  {
    account_id: DEMO_ACCOUNT_ID,
    snaptrade_transaction_id: null,
    occurred_at: "2026-01-15T12:00:00Z",
    type: "CONTRIBUTION",
    symbol: null,
    shares: null,
    amount: 5000,
    currency: "CAD",
    amount_cad: 5000,
    description: "Demo contribution",
  },
  {
    account_id: DEMO_ACCOUNT_ID,
    snaptrade_transaction_id: null,
    occurred_at: "2026-03-15T12:00:00Z",
    type: "CONTRIBUTION",
    symbol: null,
    shares: null,
    amount: 5000,
    currency: "CAD",
    amount_cad: 5000,
    description: "Demo contribution",
  },
  {
    account_id: DEMO_ACCOUNT_ID,
    snaptrade_transaction_id: null,
    occurred_at: "2026-06-15T12:00:00Z",
    type: "CONTRIBUTION",
    symbol: null,
    shares: null,
    amount: 5000,
    currency: "CAD",
    amount_cad: 5000,
    description: "Demo contribution",
  },
  {
    account_id: DEMO_ACCOUNT_ID,
    snaptrade_transaction_id: null,
    occurred_at: "2026-03-31T12:00:00Z",
    type: "DIVIDEND",
    symbol: null,
    shares: null,
    amount: 156.2,
    currency: "CAD",
    amount_cad: 156.2,
    description: "Demo dividend",
  },
  {
    account_id: DEMO_ACCOUNT_ID,
    snaptrade_transaction_id: null,
    occurred_at: "2026-06-30T12:00:00Z",
    type: "DIVIDEND",
    symbol: null,
    shares: null,
    amount: 156.2,
    currency: "CAD",
    amount_cad: 156.2,
    description: "Demo dividend",
  },
];

// Benchmark closes: start XEQT at 100.00 on 2025-12-31 and compound the
// monthly XEQT returns from the demo data, one close per month-end.
const MONTH_ENDS = [
  "2026-01-31",
  "2026-02-28",
  "2026-03-31",
  "2026-04-30",
  "2026-05-31",
  "2026-06-30",
];

const benchmarks: BenchmarkRow[] = [];
{
  let close = 100;
  for (let i = 0; i < DEMO_MONTHLY_RETURNS.length; i += 1) {
    close = close * (1 + DEMO_MONTHLY_RETURNS[i].xeqt / 100);
    benchmarks.push({
      symbol: "XEQT",
      name: "iShares Core Equity ETF",
      price_date: MONTH_ENDS[i],
      close: round4(close),
      currency: "CAD",
    });
  }
}

const fxRates: FxRateRow[] = [
  {
    base_currency: "USD",
    quote_currency: "CAD",
    rate_date: SNAPSHOT_DATE,
    rate: DEMO_USD_CAD_RATE,
    source: "demo",
  },
];

// ---------------------------------------------------------------------------
// Validate invariants — fail loudly instead of seeding bad numbers
// ---------------------------------------------------------------------------

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

function assertClose(
  actual: number,
  expected: number,
  label: string,
): void {
  if (Math.abs(actual - expected) > 0.005) {
    throw new Error(
      `Seed validation failed: ${label} is ${actual}, expected ${expected}.`,
    );
  }
}

assertClose(
  sum(holdings.map((h) => h.value)),
  DEMO_PORTFOLIO.totalValue,
  "holding values",
);
assertClose(
  sum(holdings.map((h) => h.weight ?? 0)),
  100,
  "holding weights",
);
assertClose(
  sum(
    transactions
      .filter((t) => t.type === "CONTRIBUTION")
      .map((t) => t.amount),
  ),
  DEMO_PORTFOLIO.totalContributed,
  "contributions",
);
assertClose(
  sum(
    transactions
      .filter((t) => t.type === "DIVIDEND")
      .map((t) => t.amount),
  ),
  DEMO_PORTFOLIO.dividendsYtd,
  "dividends",
);

// Benchmark closes must compound exactly from the monthly returns.
{
  const compounded =
    DEMO_MONTHLY_RETURNS.reduce(
      (acc, m) => acc * (1 + m.xeqt / 100),
      1,
    ) - 1;
  const fromCloses =
    benchmarks[benchmarks.length - 1].close / 100 - 1;
  assertClose(fromCloses, compounded, "benchmark compounding");
}

// ---------------------------------------------------------------------------
// Render INSERT statements
// ---------------------------------------------------------------------------

function sqlString(value: string | null): string {
  if (value === null) return "NULL";
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlNumber(value: number | null): string {
  return value === null ? "NULL" : String(value);
}

function sqlBool(value: boolean): string {
  return value ? "true" : "false";
}

const statements: string[] = [
  "-- TFSA Pulse demo seed — FAKE data only (see scripts/seed-demo.ts).",
  "-- Apply after supabase/migrations/0001_init.sql, once the project exists.",
  "",
  `insert into accounts (id, snaptrade_account_id, provider, nickname, currency, contribution_room_total, is_demo) values ('${DEMO_ACCOUNT_ID}', NULL, ${sqlString(account.provider)}, ${sqlString(account.nickname)}, ${sqlString(account.currency)}, ${sqlNumber(account.contribution_room_total)}, ${sqlBool(account.is_demo)}) on conflict (id) do nothing;`,
  "",
  ...holdings.map(
    (h) =>
      `insert into holdings_snapshots (account_id, snapshot_date, symbol, name, shares, price, value, currency, value_cad, weight, change_1y) values ('${h.account_id}', '${h.snapshot_date}', ${sqlString(h.symbol)}, ${sqlString(h.name)}, ${sqlNumber(h.shares)}, ${sqlNumber(h.price)}, ${sqlNumber(h.value)}, ${sqlString(h.currency)}, ${sqlNumber(h.value_cad)}, ${sqlNumber(h.weight)}, ${sqlNumber(h.change_1y)}) on conflict (account_id, snapshot_date, symbol) do nothing;`,
  ),
  "",
  ...transactions.map(
    (t) =>
      `insert into transactions (account_id, snaptrade_transaction_id, occurred_at, type, symbol, shares, amount, currency, amount_cad, description) values ('${t.account_id}', NULL, '${t.occurred_at}', '${t.type}', ${sqlString(t.symbol)}, ${sqlNumber(t.shares)}, ${sqlNumber(t.amount)}, ${sqlString(t.currency)}, ${sqlNumber(t.amount_cad)}, ${sqlString(t.description)}) on conflict (snaptrade_transaction_id) do nothing;`,
  ),
  "",
  ...benchmarks.map(
    (b) =>
      `insert into benchmarks (symbol, name, price_date, close, currency) values (${sqlString(b.symbol)}, ${sqlString(b.name)}, '${b.price_date}', ${sqlNumber(b.close)}, ${sqlString(b.currency)}) on conflict (symbol, price_date) do nothing;`,
  ),
  "",
  ...fxRates.map(
    (f) =>
      `insert into fx_rates (base_currency, quote_currency, rate_date, rate, source) values (${sqlString(f.base_currency)}, ${sqlString(f.quote_currency)}, '${f.rate_date}', ${sqlNumber(f.rate)}, ${sqlString(f.source)}) on conflict (base_currency, quote_currency, rate_date) do nothing;`,
  ),
  "",
];

const sql = statements.join("\n");

const writeFlag = process.argv.indexOf("--write");
if (writeFlag !== -1 && process.argv[writeFlag + 1]) {
  const outPath = process.argv[writeFlag + 1];
  writeFileSync(outPath, sql);
  console.error(`Wrote ${outPath}`);
} else {
  process.stdout.write(sql);
}

console.error(
  `Seed OK: 1 account, ${holdings.length} holdings, ` +
    `${transactions.length} transactions, ${benchmarks.length} benchmark ` +
    `closes, ${fxRates.length} FX rate — all FAKE demo data, snapshot ${SNAPSHOT_DATE}.`,
);

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
