// Demo-mode holdings loader for TFSA Pulse (Day 4).
//
// In demo mode the dashboard reads from lib/demo-data.ts, never from a
// brokerage. Real mode (later days) will load holdings snapshots from
// Postgres instead — this module is the seam where that swap happens.
//
// Weights are computed with computeWeights from lib/performance.ts, not
// copied from the demo data's stored weights (they agree: 40 / 25 / 20 /
// 15 — but the computed path is what the SnapTrade sync path uses too).

import { DEMO_HOLDINGS, DEMO_PORTFOLIO, type DemoHolding } from "./demo-data.ts";
import { computeWeights } from "./performance.ts";
import type { HoldingSnapshotRow } from "./schema.ts";

/** Demo holdings with weights computed via lib/performance.ts. */
export function getDemoHoldings(): DemoHolding[] {
  const rows: HoldingSnapshotRow[] = DEMO_HOLDINGS.map((h) => ({
    account_id: "demo",
    snapshot_date: DEMO_PORTFOLIO.asOf,
    symbol: h.symbol,
    name: h.name,
    shares: null,
    price: null,
    value: h.value,
    currency: "CAD",
    value_cad: h.value,
    weight: null,
    change_1y: h.change1y,
  }));
  const weighted = computeWeights(rows);
  return weighted.map((w, i) => ({
    ...DEMO_HOLDINGS[i],
    // computeWeights returns weight as a number (never null on success).
    weight: w.weight ?? DEMO_HOLDINGS[i].weight,
  }));
}

/**
 * Load holdings for the Holdings page, honouring the demo-only `demo`
 * search param used to exercise the page's states:
 *
 *   ?demo=empty — returns an empty list, so the empty state renders.
 *   ?demo=error — throws, so the error state renders.
 *   (anything else / absent) — the 4 demo holdings.
 *
 * Demo-only simulation: real mode will throw on a genuine load failure
 * instead of reading a query param.
 */
export function loadDemoHoldings(
  demo: string | string[] | undefined,
): DemoHolding[] {
  if (demo === "error") {
    throw new Error(
      "Demo simulation: holdings failed to load. (Try removing ?demo=error from the URL.)",
    );
  }
  if (demo === "empty") {
    return [];
  }
  return getDemoHoldings();
}
