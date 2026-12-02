// Live-mode data loader for TFSA Pulse — LOCAL USE ONLY.
//
// Reads the latest synced holdings snapshot (plus dividends) from
// Supabase and builds the numbers the Overview and Holdings pages
// render in live mode. The public demo never calls this module: it
// runs only when DEMO_MODE=false and both Supabase env vars are
// present (see isLiveDashboardMode); otherwise the pages render the
// demo data from lib/demo-data.ts exactly as before.
//
// Security (see CLAUDE.md): no secrets here — the Supabase URL and
// anon key are read from env vars only, never logged, never written
// into code, tests or fixtures. The anon key is the publishable key,
// safe to use from a server component; it only has the privileges
// granted on the tables (SELECT for the reads here).
//
// Account selection — BY RULE, never a hardcoded UUID:
//   1. Exclude demo accounts (is_demo = true).
//   2. Among the rest, take the account that has holdings on the
//      latest snapshot_date. (Today: the Wealthsimple TFSA holding
//      NVDA / MSFT / QQC / FBTC. The second TFSA the user calls
//      useless and the Personal account hold nothing, so they are
//      never picked.)
//   3. Ties on the latest date are broken by account id, ascending,
//      so the choice is deterministic.
// If no real account has any holdings, the loader returns null: the
// pages render an honest empty state ("no synced holdings yet — run
// npm run sync"), never demo data and never an invented number.
//
// Returns: with only ONE snapshot in the database (2026-12-02 at
// the time of writing) there is no return history, so this module
// does NOT compute a TWR or a benchmark comparison. `hasPriorSnapshot`
// tells the pages whether a second snapshot exists yet; until it
// does, the pages show the return sections as unavailable-with-reason
// instead of inventing a number.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { computeWeights, sumDividends } from "./performance.ts";
import type { HoldingSnapshotRow, TransactionRow } from "./schema.ts";

/**
 * Return the value of a required env var, or throw naming the missing
 * var (values are never logged). Deliberately NOT imported from
 * lib/env.ts: that module loads .env files from disk with node:fs /
 * node:path for the plain `node scripts/*.ts` jobs, and importing it
 * into a server component makes Turbopack trace the whole project
 * into the server output. Next.js already loads .env.local for the
 * app, so the app only needs this plain read.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing env var ${name} — add it to .env.local (see .env.example). ` +
        `The name is the only thing ever printed; values are never logged.`,
    );
  }
  return value;
}

/**
 * Contribution room, hand-entered per the PRD (CRA has no API).
 *
 * Provenance — verified 2 Dec 2026 from the user's synced
 * transactions: 2026 deposits $7,550 against $14,000 total room
 * since turning 18 in 2025 (2025 $7,000 + 2026 $7,000). The old
 * TFSA's $5,902.34 moved to the main TFSA on 17 Jul 2026 is a
 * transfer, not a new deposit, so it does not count. Room left is
 * $14,000 − $7,550 = $6,450. Update these two numbers when the
 * user confirms a new deposit or a new year of room.
 */
export const LIVE_CONTRIBUTION_ROOM_TOTAL = 14000;
export const LIVE_CONTRIBUTION_ROOM_LEFT = 6450;

export type LiveHolding = {
  symbol: string;
  name: string | null;
  shares: number | null;
  price: number | null;
  /** CAD value of the holding on the snapshot date, cents. */
  valueCad: number;
  /** Percent of the portfolio, 0–100, rounded to 2 decimals. */
  weight: number;
};

export type LivePortfolio = {
  /** Nickname of the account the rule picked (e.g. "Wealthsimple Trade TFSA"). */
  accountNickname: string;
  /** Latest snapshot date, YYYY-MM-DD. */
  asOf: string;
  /** Sum of value_cad over the snapshot, cents. */
  totalValue: number;
  /** Deposits implied by the hand-entered room: total − left. */
  totalContributed: number;
  /** Dividends year-to-date (all synced transactions are 2026, so a plain sum is YTD). */
  dividendsYtd: number;
  roomTotal: number;
  roomLeft: number;
  holdings: LiveHolding[];
  /** True once a second snapshot date exists for the account — only then can returns be computed. */
  hasPriorSnapshot: boolean;
};

/** A row of the accounts table, as the loader reads it. */
type LiveAccountRow = {
  id: string;
  nickname: string;
  is_demo: boolean;
};

/**
 * True only for the live dashboard: demo mode off AND both Supabase
 * env vars present. Read at call time (same pattern as isLiveMode
 * in lib/ai.ts) so tests can flip it. Any other combination renders
 * the demo, which is the safe default.
 */
export function isLiveDashboardMode(): boolean {
  return (
    process.env.DEMO_MODE === "false" &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
}

/**
 * Await a Supabase query and return its rows, or throw naming the
 * query that failed. A null `data` is an empty result, not an error.
 * Error messages carry the Supabase message only — never env values.
 */
async function runQuery<T>(
  query: PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
  label: string,
): Promise<T[]> {
  const { data, error } = await query;
  if (error) {
    throw new Error(`Live data load failed (${label}): ${error.message}`);
  }
  return data ?? [];
}

/** A money value from a row: must be a real number, never null/NaN — fail loudly instead of rendering a wrong balance. */
function num(value: unknown, label: string): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error(`Live data load failed: ${label} is not a number.`);
  }
  return value;
}

/** A nullable money value: null stays null, anything else must be a real number. */
function numOrNull(value: unknown, label: string): number | null {
  if (value === null) return null;
  return num(value, label);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Load the live portfolio from Supabase. Returns null when no real
 * account has any synced holdings yet — the pages render an honest
 * empty state for that case. Throws on a Supabase error or on a row
 * whose money fields are not numbers.
 *
 * `client` is injected so tests can pass a fake; production callers
 * use loadLivePortfolioFromEnv().
 */
export async function loadLivePortfolio(
  client: SupabaseClient,
): Promise<LivePortfolio | null> {
  // 1. Real (non-demo) accounts only.
  const accounts = await runQuery<LiveAccountRow>(
    client
      .from("accounts")
      .select("id,nickname,is_demo")
      .eq("is_demo", false),
    "accounts",
  );
  if (accounts.length === 0) return null;

  // 2. Latest snapshot date per real account; pick the account whose
  // latest date is newest (ties: smallest account id, deterministic).
  let latest: { account: LiveAccountRow; date: string } | null = null;
  for (const account of accounts) {
    const rows = await runQuery<{ snapshot_date: string }>(
      client
        .from("holdings_snapshots")
        .select("snapshot_date")
        .eq("account_id", account.id)
        .order("snapshot_date", { ascending: false })
        .limit(1),
      "holdings_snapshots latest date",
    );
    if (rows.length === 0) continue;
    // ISO dates (YYYY-MM-DD) compare correctly as strings.
    const date = rows[0].snapshot_date;
    if (
      !latest ||
      date > latest.date ||
      (date === latest.date && account.id < latest.account.id)
    ) {
      latest = { account, date };
    }
  }
  // No real holdings synced yet.
  if (!latest) return null;

  // 3. Holdings on that date.
  const rawRows = await runQuery<Record<string, unknown>>(
    client
      .from("holdings_snapshots")
      .select(
        "account_id,snapshot_date,symbol,name,shares,price,value,currency,value_cad,weight,change_1y",
      )
      .eq("account_id", latest.account.id)
      .eq("snapshot_date", latest.date)
      .order("symbol"),
    "holdings_snapshots",
  );
  if (rawRows.length === 0) return null;
  const snapshotRows: HoldingSnapshotRow[] = rawRows.map((r) => ({
    account_id: String(r.account_id),
    snapshot_date: String(r.snapshot_date),
    symbol: String(r.symbol),
    name: r.name === null ? null : String(r.name),
    shares: numOrNull(r.shares, "holdings_snapshots.shares"),
    price: numOrNull(r.price, "holdings_snapshots.price"),
    value: num(r.value, "holdings_snapshots.value"),
    currency: String(r.currency),
    value_cad: num(r.value_cad, "holdings_snapshots.value_cad"),
    weight: numOrNull(r.weight, "holdings_snapshots.weight"),
    change_1y: numOrNull(r.change_1y, "holdings_snapshots.change_1y"),
  }));
  // computeWeights throws on an empty list or a zero total — both
  // mean corrupt snapshot data, so failing loudly is correct here.
  const weighted = computeWeights(snapshotRows);
  const holdings: LiveHolding[] = weighted.map((h) => {
    if (h.weight === null) {
      throw new Error(
        "Live data load failed: computeWeights returned a null weight.",
      );
    }
    return {
      symbol: h.symbol,
      name: h.name,
      shares: h.shares,
      price: h.price,
      valueCad: h.value_cad,
      weight: h.weight,
    };
  });
  const totalValue = round2(
    holdings.reduce((acc, h) => acc + h.valueCad, 0),
  );

  // 4. Dividends year-to-date for the account (sumDividends ignores
  // every non-DIVIDEND row; all synced transactions are 2026).
  const txRows = await runQuery<TransactionRow>(
    client
      .from("transactions")
      .select(
        "account_id,snaptrade_transaction_id,occurred_at,type,symbol,shares,amount,currency,amount_cad,description",
      )
      .eq("account_id", latest.account.id),
    "transactions",
  );
  const dividendsYtd = sumDividends(txRows);

  // 5. Is there an earlier snapshot date for this account? Only then
  // can a return be computed.
  const prior = await runQuery<{ snapshot_date: string }>(
    client
      .from("holdings_snapshots")
      .select("snapshot_date")
      .eq("account_id", latest.account.id)
      .lt("snapshot_date", latest.date)
      .limit(1),
    "holdings_snapshots prior date",
  );

  return {
    accountNickname: latest.account.nickname,
    asOf: latest.date,
    totalValue,
    totalContributed:
      LIVE_CONTRIBUTION_ROOM_TOTAL - LIVE_CONTRIBUTION_ROOM_LEFT,
    dividendsYtd,
    roomTotal: LIVE_CONTRIBUTION_ROOM_TOTAL,
    roomLeft: LIVE_CONTRIBUTION_ROOM_LEFT,
    holdings,
    hasPriorSnapshot: prior.length > 0,
  };
}

/**
 * loadLivePortfolio with a client built from env vars. Throws naming
 * the missing var when the Supabase env is incomplete — pages only
 * call this after isLiveDashboardMode() is true, so this is a
 * defensive failure, not a normal path. Values are never logged.
 */
export async function loadLivePortfolioFromEnv(): Promise<LivePortfolio | null> {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const client = createClient(url, anonKey);
  return loadLivePortfolio(client);
}
