// Performance engine — TFSA Pulse, Day 3.
//
// Pure functions only: no I/O, no env vars, no network. Every formula here
// is unit-tested against hand-checked numbers in tests/performance.test.ts
// (see CLAUDE.md: "Write tests for all maths").
//
// Conventions:
//   - Returns are decimals, not percents: 0.0654 means 6.54%.
//   - Weights are percents, 0-100, rounded to 2 decimals (matches the
//     schema's `weight` column and the demo data's whole-number weights).
//   - Money is rounded to 2 decimals (cents) where a function returns a
//     currency amount.

import type { HoldingSnapshotRow, TransactionRow } from "./schema.ts";

// ---------------------------------------------------------------------------
// 1. Time-weighted return from sub-period returns
// ---------------------------------------------------------------------------

/**
 * Chain sub-period returns into one time-weighted return (decimal).
 *
 *   TWR = (1 + r1) * (1 + r2) * ... * (1 + rn) - 1
 *
 * Each r is a decimal (0.012 = +1.2%). Because each sub-period is chained,
 * cash flowing in or out between sub-periods never looks like a gain or a
 * loss — that is the whole point of TWR for a TFSA with contributions.
 *
 * Note: the demo portfolio's 6 monthly returns (1.2, -0.8, 2.1, 1.5, 0.6,
 * 1.8 %) compound to ~6.54%, NOT the 9.4% 1-year figure in demo-data.ts.
 * The 9.4% covers a full year; these 6 months are only half of it, so do
 * not expect them to match.
 */
export function timeWeightedReturn(periodReturns: number[]): number {
  return periodReturns.reduce((acc, r) => acc * (1 + r), 1) - 1;
}

// ---------------------------------------------------------------------------
// 2. Time-weighted return from valuation points with external cash flows
// ---------------------------------------------------------------------------

/**
 * One sub-period between two valuations, with any external cash flow that
 * happened during it (a contribution, or a withdrawal as a negative flow).
 *
 *   flow > 0: money added (contribution) — excluded from the return.
 *   flow < 0: money removed (withdrawal) — excluded from the return.
 *   flow = 0: no cash flow; the return is just endValue / startValue - 1.
 */
export type ValuationPoint = {
  startValue: number;
  endValue: number;
  flow: number;
};

/**
 * True time-weighted return from valuation points with external cash flows.
 *
 * For each sub-period the return is r = (endValue - flow) / startValue,
 * then the sub-period returns are chained the same way as
 * timeWeightedReturn(). Subtracting the flow removes the cash movement
 * from the performance, so a $500 contribution is not mistaken for a
 * $500 gain.
 *
 * Throws if any startValue is 0 — a return from a zero starting balance
 * is undefined (the first sub-period after opening an account needs a
 * starting value, e.g. the contribution itself as the flow).
 */
export function twrFromValuations(points: ValuationPoint[]): number {
  const subPeriodReturns = points.map((p) => {
    if (p.startValue === 0) {
      throw new Error(
        "twrFromValuations: startValue is 0 — a return from a zero " +
          "starting balance is undefined.",
      );
    }
    return (p.endValue - p.flow) / p.startValue - 1;
  });
  return timeWeightedReturn(subPeriodReturns);
}

// ---------------------------------------------------------------------------
// 3. Benchmark return from a price series
// ---------------------------------------------------------------------------

/**
 * Total return of a benchmark over a price series (decimal):
 *
 *   (last close / first close) - 1
 *
 * `closes` must hold at least two prices (a start and an end). Throws on
 * fewer, or on a first close of 0.
 */
export function benchmarkReturn(closes: number[]): number {
  if (closes.length < 2) {
    throw new Error(
      "benchmarkReturn: need at least two closes (a start and an end).",
    );
  }
  const first = closes[0];
  if (first === 0) {
    throw new Error("benchmarkReturn: first close is 0.");
  }
  return closes[closes.length - 1] / first - 1;
}

// ---------------------------------------------------------------------------
// 4. Portfolio vs benchmark comparison
// ---------------------------------------------------------------------------

export type BenchmarkComparison = {
  /** Portfolio return, decimal (0.094 = 9.4%). */
  portfolio: number;
  /** Benchmark return, decimal (0.071 = 7.1%). */
  benchmark: number;
  /**
   * Outperformance, decimal: portfolio - benchmark. Positive means the
   * portfolio beat the benchmark; 0.023 means it beat it by 2.3
   * percentage points.
   */
  outperformance: number;
};

/**
 * Compare a portfolio return against a benchmark return.
 *
 * All three fields are decimals, matching the other functions in this
 * file (e.g. timeWeightedReturn, benchmarkReturn). Multiply by 100 to
 * display as percents / percentage points.
 */
export function benchmarkComparison(
  portfolioReturn: number,
  benchmarkReturnValue: number,
): BenchmarkComparison {
  return {
    portfolio: portfolioReturn,
    benchmark: benchmarkReturnValue,
    outperformance: portfolioReturn - benchmarkReturnValue,
  };
}

// ---------------------------------------------------------------------------
// 5. Currency conversion to CAD
// ---------------------------------------------------------------------------

export type Currency = "CAD" | "USD";

/**
 * Convert an amount to CAD, rounded to 2 decimals (cents).
 *
 *   CAD passes through unchanged.
 *   USD multiplies by the USD->CAD rate (demo rate 1.426).
 *
 * Throws on any other currency — silently guessing a conversion for an
 * unknown currency would corrupt every number downstream. Add the
 * currency (and its rate) explicitly when a new one is supported.
 */
export function convertToCad(
  amount: number,
  currency: string,
  usdToCadRate: number,
): number {
  switch (currency) {
    case "CAD":
      return round2(amount);
    case "USD":
      return round2(amount * usdToCadRate);
    default:
      throw new Error(
        `convertToCad: unsupported currency "${currency}" — only CAD and ` +
          `USD are supported.`,
      );
  }
}

// ---------------------------------------------------------------------------
// 6. Dividends year-to-date
// ---------------------------------------------------------------------------

/**
 * Sum the CAD amount of all DIVIDEND transactions.
 *
 * Uses `amount_cad` (the converted amount); a null `amount_cad` counts as
 * 0. Non-dividend transactions (buys, sells, contributions, withdrawals,
 * fees) are ignored. The result is rounded to 2 decimals.
 */
export function sumDividends(transactions: TransactionRow[]): number {
  return round2(
    transactions
      .filter((t) => t.type === "DIVIDEND")
      .reduce((acc, t) => acc + (t.amount_cad ?? 0), 0),
  );
}

// ---------------------------------------------------------------------------
// 7. Contribution room
// ---------------------------------------------------------------------------

export type ContributionRoom = {
  /** Total lifetime room (hand-entered; CRA has no API). */
  roomTotal: number;
  /** Contributions minus withdrawals, in CAD. */
  netContributions: number;
  /** roomTotal - netContributions. Negative means over-contributed. */
  roomLeft: number;
};

/**
 * Contribution room left, reconciled from the transaction history:
 *
 *   netContributions = contributions - withdrawals (amount_cad)
 *   roomLeft         = roomTotal - netContributions
 *
 * NOTE — demo data discrepancy, left as-is on purpose: the demo
 * portfolio's hand-entered room is $12,500 left of a $95,000 total
 * (demo-data.ts), but its transaction history has $15,000 contributed
 * and no withdrawals, which would reconcile to $80,000 left. Per the
 * PRD (feature 3) room is entered by hand because CRA has no API, so
 * the hand-entered figure wins for the demo and demo-data.ts is NOT
 * changed to force a match. In real mode the room should be reconciled
 * from transactions with this function, and a mismatch between the
 * hand-entered room and the transaction history should be surfaced to
 * the user (an over-contribution costs 1% per month).
 */
export function contributionRoom(
  roomTotal: number,
  transactions: TransactionRow[],
): ContributionRoom {
  let netContributions = 0;
  for (const t of transactions) {
    const amountCad = t.amount_cad ?? 0;
    if (t.type === "CONTRIBUTION") {
      netContributions += amountCad;
    } else if (t.type === "WITHDRAWAL") {
      netContributions -= amountCad;
    }
  }
  netContributions = round2(netContributions);
  return {
    roomTotal,
    netContributions,
    roomLeft: round2(roomTotal - netContributions),
  };
}

// ---------------------------------------------------------------------------
// 8. Holding weights
// ---------------------------------------------------------------------------

/**
 * Fill in each holding's `weight` (percent of portfolio, 0-100, rounded
 * to 2 decimals) from its CAD value:
 *
 *   weight = value_cad / totalValueCad * 100
 *
 * This is the function the SnapTrade mapper in lib/snaptrade.ts defers
 * to ("computed after all positions are known (Day 3)") — it needs the
 * whole snapshot before any single weight can be computed. Weights use
 * `value_cad` so a mixed-currency portfolio is measured in one currency.
 * Returns new row objects; the input rows are not mutated.
 *
 * Throws on an empty list or a total CAD value of 0 — a weight is
 * meaningless when there is nothing to divide by.
 */
export function computeWeights(
  holdings: HoldingSnapshotRow[],
): HoldingSnapshotRow[] {
  if (holdings.length === 0) {
    throw new Error("computeWeights: no holdings to weight.");
  }
  const totalValueCad = holdings.reduce((acc, h) => acc + h.value_cad, 0);
  if (totalValueCad === 0) {
    throw new Error(
      "computeWeights: total CAD value is 0 — weights are undefined.",
    );
  }
  return holdings.map((h) => ({
    ...h,
    weight: round2((h.value_cad / totalValueCad) * 100),
  }));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
