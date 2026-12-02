// Tests for the Day 3 performance engine (lib/performance.ts) and the
// Day 2 SnapTrade mappers (lib/snaptrade.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
// Every formula is checked against HAND-CHECKED numbers; the arithmetic
// is written out in a comment above each test so a wrong expectation can
// be spotted without re-deriving it.
//
// Money is compared exactly (cents); returns are compared within a small
// tolerance because chained floating-point multiplication is not exact.

import test from "node:test";
import assert from "node:assert/strict";
import {
  timeWeightedReturn,
  twrFromValuations,
  benchmarkReturn,
  benchmarkComparison,
  convertToCad,
  sumDividends,
  contributionRoom,
  computeWeights,
} from "../lib/performance.ts";
import {
  toHoldingSnapshotRow,
  toTransactionRow,
} from "../lib/snaptrade.ts";
import type {
  HoldingSnapshotRow,
  TransactionRow,
} from "../lib/schema.ts";

/** Assert two decimals are close enough that the difference is float noise. */
function assertClose(actual: number, expected: number, tol = 1e-9): void {
  assert.ok(
    Math.abs(actual - expected) < tol,
    `expected ${actual} to be within ${tol} of ${expected}`,
  );
}

function tx(
  overrides: Partial<TransactionRow> & { type: TransactionRow["type"] },
): TransactionRow {
  return {
    account_id: "demo",
    snaptrade_transaction_id: null,
    occurred_at: "2026-01-15T12:00:00Z",
    symbol: null,
    shares: null,
    amount: 0,
    currency: "CAD",
    amount_cad: 0,
    description: null,
    ...overrides,
  };
}

function holding(
  overrides: Partial<HoldingSnapshotRow> & { symbol: string },
): HoldingSnapshotRow {
  return {
    account_id: "demo",
    snapshot_date: "2026-12-01",
    name: null,
    shares: null,
    price: null,
    value: 0,
    currency: "CAD",
    value_cad: 0,
    weight: null,
    change_1y: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. timeWeightedReturn
// ---------------------------------------------------------------------------

test("timeWeightedReturn: two +10% periods chain to +21%", () => {
  // 1.10 x 1.10 - 1 = 1.21 - 1 = 0.21
  assertClose(timeWeightedReturn([0.1, 0.1]), 0.21);
});

test("timeWeightedReturn: +5% then -5% is not zero, it is -0.25%", () => {
  // 1.05 x 0.95 - 1 = 0.9975 - 1 = -0.0025
  assertClose(timeWeightedReturn([0.05, -0.05]), -0.0025);
});

test("timeWeightedReturn: no periods is a 0% return", () => {
  assert.strictEqual(timeWeightedReturn([]), 0);
});

test("timeWeightedReturn: a single period passes through", () => {
  assertClose(timeWeightedReturn([0.034]), 0.034);
});

test("timeWeightedReturn: demo 6 months compound to ~6.54%, not 9.4%", () => {
  // Monthly returns from demo-data.ts, as decimals:
  // 1.012 x 0.992 x 1.021 x 1.015 x 1.006 x 1.018 - 1
  // = 1.003904 x 1.021 = 1.024985984
  //   x 1.015 = 1.04036077376
  //   x 1.006 = 1.04660293840256
  //   x 1.018 = 1.0654417912938061
  //   - 1 = 0.0654417912938061  (~6.54%)
  // The 9.4% in demo-data.ts is the 1-YEAR figure; these 6 months are
  // only half the year, so they must NOT match.
  const months = [1.2, -0.8, 2.1, 1.5, 0.6, 1.8].map((p) => p / 100);
  assertClose(timeWeightedReturn(months), 0.06544179129380567, 1e-12);
});

test("timeWeightedReturn: demo XEQT 6 months compound to ~4.99%", () => {
  // 1.009 x 0.995 x 1.014 x 1.011 x 1.008 x 1.012 - 1 = 0.049891457765870895
  const months = [0.9, -0.5, 1.4, 1.1, 0.8, 1.2].map((p) => p / 100);
  assertClose(timeWeightedReturn(months), 0.049891457765870895, 1e-12);
});

// ---------------------------------------------------------------------------
// 2. twrFromValuations
// ---------------------------------------------------------------------------

test("twrFromValuations: one period, no flow, is a simple return", () => {
  // (10500 - 0) / 10000 - 1 = 1.05 - 1 = 0.05
  assertClose(twrFromValuations([{ startValue: 10000, endValue: 10500, flow: 0 }]), 0.05);
});

test("twrFromValuations: a contribution is not counted as a gain", () => {
  // Period 1: (10500 - 0) / 10000 - 1 = 0.05
  // Period 2: (11000 - 500) / 10500 - 1 = 10500/10500 - 1 = 0
  // Chained: 1.05 x 1.00 - 1 = 0.05. The $500 deposit added no return.
  assertClose(
    twrFromValuations([
      { startValue: 10000, endValue: 10500, flow: 0 },
      { startValue: 10500, endValue: 11000, flow: 500 },
    ]),
    0.05,
  );
});

test("twrFromValuations: a withdrawal is not counted as a loss", () => {
  // (900 - (-100)) / 1000 - 1 = 1000/1000 - 1 = 0.
  // The account fell $100 only because $100 was taken out.
  assertClose(twrFromValuations([{ startValue: 1000, endValue: 900, flow: -100 }]), 0);
});

test("twrFromValuations: growth on top of a contribution is counted", () => {
  // (1200 - 100) / 1000 - 1 = 1100/1000 - 1 = 0.10
  assertClose(twrFromValuations([{ startValue: 1000, endValue: 1200, flow: 100 }]), 0.1);
});

test("twrFromValuations: throws on a zero starting value", () => {
  assert.throws(
    () => twrFromValuations([{ startValue: 0, endValue: 500, flow: 500 }]),
    /startValue is 0/,
  );
});

// ---------------------------------------------------------------------------
// 3. benchmarkReturn
// ---------------------------------------------------------------------------

test("benchmarkReturn: 100 to 105.50 is +5.5%", () => {
  // 105.5 / 100 - 1 = 0.055
  assertClose(benchmarkReturn([100, 105.5]), 0.055);
});

test("benchmarkReturn: demo XEQT closes compound to the same ~4.99% as the monthly returns", () => {
  // Start XEQT at 100.00 on 2025-12-31, compound the demo monthly XEQT
  // returns (0.9, -0.5, 1.4, 1.1, 0.8, 1.2 %):
  // 100.9, 100.3955, 101.801037, 102.920848407, 103.744215194256,
  // 104.989145776587. 104.989145776587 / 100 - 1 = 0.04989145776587.
  // This must agree with timeWeightedReturn on the same months (above).
  const closes = [
    100, 100.9, 100.3955, 101.801037, 102.920848407, 103.744215194256,
    104.989145776587,
  ];
  assertClose(benchmarkReturn(closes), 0.049891457765870895, 1e-12);
});

test("benchmarkReturn: uses only first and last closes", () => {
  // 120 / 80 - 1 = 0.5, whatever happens in between.
  assertClose(benchmarkReturn([80, 70, 95, 120]), 0.5);
});

test("benchmarkReturn: throws with fewer than two closes", () => {
  assert.throws(() => benchmarkReturn([100]), /at least two closes/);
  assert.throws(() => benchmarkReturn([]), /at least two closes/);
});

test("benchmarkReturn: throws when the first close is 0", () => {
  assert.throws(() => benchmarkReturn([0, 100]), /first close is 0/);
});

// ---------------------------------------------------------------------------
// 4. benchmarkComparison
// ---------------------------------------------------------------------------

test("benchmarkComparison: demo 9.4% vs XEQT 7.1% is +2.3 points", () => {
  // 0.094 - 0.071 = 0.023 (decimals; x100 = 2.3 percentage points)
  const c = benchmarkComparison(0.094, 0.071);
  assert.strictEqual(c.portfolio, 0.094);
  assert.strictEqual(c.benchmark, 0.071);
  assertClose(c.outperformance, 0.023);
});

test("benchmarkComparison: underperformance is negative", () => {
  // 0.05 - 0.08 = -0.03
  assertClose(benchmarkComparison(0.05, 0.08).outperformance, -0.03);
});

test("benchmarkComparison: matching the benchmark is zero", () => {
  assert.strictEqual(benchmarkComparison(0.06, 0.06).outperformance, 0);
});

// ---------------------------------------------------------------------------
// 5. convertToCad
// ---------------------------------------------------------------------------

test("convertToCad: CAD passes through unchanged", () => {
  assert.strictEqual(convertToCad(100, "CAD", 1.426), 100);
  assert.strictEqual(convertToCad(0, "CAD", 1.426), 0);
});

test("convertToCad: CAD rounds to cents", () => {
  // 123.456 -> 123.46
  assert.strictEqual(convertToCad(123.456, "CAD", 1.426), 123.46);
});

test("convertToCad: USD multiplies by the rate (demo 1.426)", () => {
  // 100 x 1.426 = 142.60
  assert.strictEqual(convertToCad(100, "USD", 1.426), 142.6);
});

test("convertToCad: USD rounds to cents", () => {
  // 10.005 x 1.426 = 14.26713 -> 14.27
  assert.strictEqual(convertToCad(10.005, "USD", 1.426), 14.27);
});

test("convertToCad: throws on an unsupported currency", () => {
  assert.throws(() => convertToCad(100, "EUR", 1.426), /unsupported currency "EUR"/);
  assert.throws(() => convertToCad(100, "", 1.426), /unsupported currency/);
});

// ---------------------------------------------------------------------------
// 6. sumDividends
// ---------------------------------------------------------------------------

test("sumDividends: demo dividends sum to $312.40", () => {
  // 156.20 + 156.20 = 312.40; the $5,000 contribution is ignored.
  const rows = [
    tx({ type: "CONTRIBUTION", amount: 5000, amount_cad: 5000 }),
    tx({ type: "DIVIDEND", amount: 156.2, amount_cad: 156.2 }),
    tx({ type: "DIVIDEND", amount: 156.2, amount_cad: 156.2 }),
  ];
  assert.strictEqual(sumDividends(rows), 312.4);
});

test("sumDividends: ignores buys, sells, withdrawals and fees", () => {
  const rows = [
    tx({ type: "BUY", amount_cad: 1000 }),
    tx({ type: "SELL", amount_cad: 500 }),
    tx({ type: "WITHDRAWAL", amount_cad: 200 }),
    tx({ type: "FEE", amount_cad: 10 }),
    tx({ type: "DIVIDEND", amount_cad: 25.5 }),
  ];
  assert.strictEqual(sumDividends(rows), 25.5);
});

test("sumDividends: a dividend with null amount_cad counts as 0", () => {
  const rows = [
    tx({ type: "DIVIDEND", amount_cad: null }),
    tx({ type: "DIVIDEND", amount_cad: 10 }),
  ];
  assert.strictEqual(sumDividends(rows), 10);
});

test("sumDividends: no transactions is 0", () => {
  assert.strictEqual(sumDividends([]), 0);
});

// ---------------------------------------------------------------------------
// 7. contributionRoom
// ---------------------------------------------------------------------------

test("contributionRoom: $15,000 contributed of $95,000 leaves $80,000", () => {
  // net = 5000 + 5000 + 5000 - 0 = 15000; 95000 - 15000 = 80000.
  // NOTE: this is the transaction-reconciled figure. The demo portfolio
  // hand-enters $12,500 left instead (see the comment in
  // lib/performance.ts) — the two do not reconcile, and the hand-entered
  // figure is deliberately left alone.
  const rows = [
    tx({ type: "CONTRIBUTION", amount_cad: 5000 }),
    tx({ type: "CONTRIBUTION", amount_cad: 5000 }),
    tx({ type: "CONTRIBUTION", amount_cad: 5000 }),
  ];
  const room = contributionRoom(95000, rows);
  assert.strictEqual(room.roomTotal, 95000);
  assert.strictEqual(room.netContributions, 15000);
  assert.strictEqual(room.roomLeft, 80000);
});

test("contributionRoom: withdrawals restore room", () => {
  // net = 15000 - 2000 = 13000; 95000 - 13000 = 82000.
  const rows = [
    tx({ type: "CONTRIBUTION", amount_cad: 15000 }),
    tx({ type: "WITHDRAWAL", amount_cad: 2000 }),
  ];
  assert.strictEqual(contributionRoom(95000, rows).roomLeft, 82000);
});

test("contributionRoom: over-contribution goes negative", () => {
  // net = 12000; 10000 - 12000 = -2000 (over by $2,000).
  const rows = [tx({ type: "CONTRIBUTION", amount_cad: 12000 })];
  assert.strictEqual(contributionRoom(10000, rows).roomLeft, -2000);
});

test("contributionRoom: no transactions leaves the full room", () => {
  assert.strictEqual(contributionRoom(95000, []).roomLeft, 95000);
});

// ---------------------------------------------------------------------------
// 8. computeWeights
// ---------------------------------------------------------------------------

test("computeWeights: demo holdings come out 40 / 25 / 20 / 15", () => {
  // Total = 7368.22 + 4605.14 + 3684.11 + 2763.08 = 18420.55.
  // 7368.22 / 18420.55 x 100 = 40; 4605.14 / 18420.55 x 100 = 25;
  // 3684.11 / 18420.55 x 100 = 20; 2763.08 / 18420.55 x 100 = 15.
  const rows = [
    holding({ symbol: "XEQT", value: 7368.22, value_cad: 7368.22 }),
    holding({ symbol: "NVDA", value: 4605.14, value_cad: 4605.14 }),
    holding({ symbol: "MSFT", value: 3684.11, value_cad: 3684.11 }),
    holding({ symbol: "QQC", value: 2763.08, value_cad: 2763.08 }),
  ];
  const weighted = computeWeights(rows);
  assert.deepStrictEqual(
    weighted.map((h) => h.weight),
    [40, 25, 20, 15],
  );
});

test("computeWeights: 100 and 300 split 25 / 75", () => {
  // Total = 400; 100/400 x 100 = 25; 300/400 x 100 = 75.
  const rows = [
    holding({ symbol: "A", value_cad: 100 }),
    holding({ symbol: "B", value_cad: 300 }),
  ];
  assert.deepStrictEqual(
    computeWeights(rows).map((h) => h.weight),
    [25, 75],
  );
});

test("computeWeights: weights use value_cad, not value", () => {
  // A USD holding worth $100 USD = $142.60 CAD vs a $142.60 CAD holding:
  // each is half the portfolio, 50 / 50 — even though `value` differs.
  const rows = [
    holding({ symbol: "USD", value: 100, currency: "USD", value_cad: 142.6 }),
    holding({ symbol: "CAD", value: 142.6, currency: "CAD", value_cad: 142.6 }),
  ];
  assert.deepStrictEqual(
    computeWeights(rows).map((h) => h.weight),
    [50, 50],
  );
});

test("computeWeights: does not mutate the input rows", () => {
  const rows = [holding({ symbol: "A", value_cad: 100 })];
  computeWeights(rows);
  assert.strictEqual(rows[0].weight, null);
});

test("computeWeights: throws on an empty list or a zero total", () => {
  assert.throws(() => computeWeights([]), /no holdings/);
  assert.throws(
    () => computeWeights([holding({ symbol: "A", value_cad: 0 })]),
    /total CAD value is 0/,
  );
});

// ---------------------------------------------------------------------------
// Day 2 SnapTrade mappers (unit-tested on Day 3, per lib/snaptrade.ts)
// ---------------------------------------------------------------------------

test("toHoldingSnapshotRow: CAD position passes value through, weight null", () => {
  // Value is units x price — the /positions/all shape carries no
  // market_value. 100 x 30 = 3000.
  const row = toHoldingSnapshotRow(
    { instrument: { kind: "etf", symbol: "XEQT", description: "iShares Core Equity ETF" }, units: 100, price: 30, currency: "CAD" },
    "acct-1",
    "2026-12-01",
    1.426,
  );
  assert.notEqual(row, null);
  assert.strictEqual(row!.value, 3000);
  assert.strictEqual(row!.value_cad, 3000);
  assert.strictEqual(row!.currency, "CAD");
  assert.strictEqual(row!.weight, null);
  assert.strictEqual(row!.change_1y, null);
});

test("toHoldingSnapshotRow: USD position converts at the demo rate 1.426", () => {
  // 10 units x 10 USD = 100 USD; 100 USD x 1.426 = 142.60 CAD
  const row = toHoldingSnapshotRow(
    { instrument: { kind: "stock", symbol: "NVDA" }, units: 10, price: 10, currency: "USD" },
    "acct-1",
    "2026-12-01",
    1.426,
  );
  assert.notEqual(row, null);
  assert.strictEqual(row!.value, 100);
  assert.strictEqual(row!.value_cad, 142.6);
});

test("toHoldingSnapshotRow: fractional units x price rounds to cents", () => {
  // 8.3326 x 152.5 = 1270.7215 -> 1270.72
  const row = toHoldingSnapshotRow(
    { instrument: { kind: "stock", symbol: "NVDA" }, units: 8.3326, price: 152.5, currency: "USD" },
    "acct-1",
    "2026-12-01",
    1.426,
  );
  assert.notEqual(row, null);
  assert.strictEqual(row!.value, 1270.72);
});

test("toHoldingSnapshotRow: missing currency defaults to CAD, missing value to 0", () => {
  const row = toHoldingSnapshotRow(
    { instrument: { kind: "stock", symbol: "MSFT" } },
    "acct-1",
    "2026-12-01",
    1.426,
  );
  assert.notEqual(row, null);
  assert.strictEqual(row!.currency, "CAD");
  assert.strictEqual(row!.value, 0);
  assert.strictEqual(row!.value_cad, 0);
});

test("toHoldingSnapshotRow: drops cash-equivalent, derivative and instrument-less positions", () => {
  assert.strictEqual(
    toHoldingSnapshotRow(
      { instrument: { kind: "stock", symbol: "CASH" }, cash_equivalent: true, units: 50, price: 1, currency: "CAD" },
      "acct-1",
      "2026-12-01",
      1.426,
    ),
    null,
  );
  assert.strictEqual(
    toHoldingSnapshotRow(
      { instrument: { kind: "option", symbol: "AAPL 240119C00150000" }, units: 1, price: 5, currency: "USD" },
      "acct-1",
      "2026-12-01",
      1.426,
    ),
    null,
  );
  assert.strictEqual(
    toHoldingSnapshotRow(
      { instrument: { kind: "future", symbol: "ESZ6" }, units: 1, price: 6000, currency: "USD" },
      "acct-1",
      "2026-12-01",
      1.426,
    ),
    null,
  );
  assert.strictEqual(
    toHoldingSnapshotRow(
      { units: 10, price: 30, currency: "CAD" },
      "acct-1",
      "2026-12-01",
      1.426,
    ),
    null,
  );
});

test("toTransactionRow: CAD dividend passes through with type DIVIDEND", () => {
  const row = toTransactionRow(
    { transaction_id: "tx-1", date: "2026-03-31T12:00:00Z", type: "DIVIDEND", amount: 156.2, priced_in: { kind: "currency", code: "CAD" } },
    "acct-1",
    1.426,
  );
  assert.strictEqual(row.type, "DIVIDEND");
  assert.strictEqual(row.amount, 156.2);
  assert.strictEqual(row.amount_cad, 156.2);
  assert.strictEqual(row.snaptrade_transaction_id, "tx-1");
  assert.strictEqual(row.occurred_at, "2026-03-31T12:00:00Z");
});

test("toTransactionRow: USD amount converts at 1.426", () => {
  // 100 USD x 1.426 = 142.60 CAD
  const row = toTransactionRow(
    { type: "SELL", amount: 100, priced_in: { kind: "currency", code: "USD" } },
    "acct-1",
    1.426,
  );
  assert.strictEqual(row.type, "SELL");
  assert.strictEqual(row.amount_cad, 142.6);
});

test("toTransactionRow: symbol comes from instrument, currency from priced_in code", () => {
  const row = toTransactionRow(
    {
      transaction_id: "tx-2",
      type: "BUY",
      date: "2026-11-02T15:30:00Z",
      amount: -300,
      priced_in: { kind: "currency", code: "CAD" },
      instrument: { kind: "etf", symbol: "XEQT" },
      units: 10,
    },
    "acct-1",
    1.426,
  );
  assert.strictEqual(row.symbol, "XEQT");
  assert.strictEqual(row.shares, 10);
  assert.strictEqual(row.currency, "CAD");
});

test("toTransactionRow: type mapping covers DEPOSIT, lowercase, option opens and unknown types", () => {
  assert.strictEqual(
    toTransactionRow({ type: "DEPOSIT" }, "acct-1", 1.426).type,
    "CONTRIBUTION",
  );
  assert.strictEqual(
    toTransactionRow({ type: "buy" }, "acct-1", 1.426).type,
    "BUY",
  );
  assert.strictEqual(
    toTransactionRow({ type: "BUY_TO_OPEN" }, "acct-1", 1.426).type,
    "BUY",
  );
  assert.strictEqual(
    toTransactionRow({ type: "SELL_TO_CLOSE" }, "acct-1", 1.426).type,
    "SELL",
  );
  assert.strictEqual(
    toTransactionRow({ type: "SOMETHING_ELSE" }, "acct-1", 1.426).type,
    "OTHER",
  );
  assert.strictEqual(
    toTransactionRow({}, "acct-1", 1.426).type,
    "OTHER",
  );
});
