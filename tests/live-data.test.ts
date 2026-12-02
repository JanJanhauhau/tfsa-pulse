// Tests for the live-mode data loader (lib/live-data.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
// The Supabase client is faked: no test ever hits a real Supabase
// project, and every value is fake (FAKE symbols, round numbers).
// What is checked:
//   - Account selection BY RULE: demo accounts excluded (even when
//     the demo account has the latest snapshot), empty TFSA and
//     Personal excluded, the account with holdings on the latest
//     snapshot date picked.
//   - Empty state: null when no real account has any holdings.
//   - Total value and weights maths against hand-checked numbers,
//     including a rounding case.
//   - Dividends YTD sums only DIVIDEND rows.
//   - Mode switch: live only when DEMO_MODE=false AND both Supabase
//     env vars are present; anything else is demo.
//   - A Supabase error throws naming the query; a row with a
//     non-numeric money field throws instead of rendering a wrong
//     balance.

import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LIVE_CONTRIBUTION_ROOM_LEFT,
  LIVE_CONTRIBUTION_ROOM_TOTAL,
  isLiveDashboardMode,
  loadLivePortfolio,
  loadLivePortfolioFromEnv,
} from "../lib/live-data.ts";

// --- Fake Supabase client. -----------------------------------------------
// A minimal query builder: from(table).select(cols) then eq / lt /
// order / limit, awaitable like the real builder. Filters, ordering
// and limits are APPLIED to the canned rows, so the loader's rule
// logic is exercised for real. Canned rows are plain records.

type Row = Record<string, unknown>;
type Filter = { op: "eq" | "lt"; column: string; value: unknown };

type SupabaseResponse = {
  data: Row[] | null;
  error: { message: string } | null;
};

class FakeQuery {
  private fake: FakeClient;
  private table: string;
  private filters: Filter[] = [];
  private orderBy: { column: string; ascending: boolean } | null = null;
  private limitN: number | null = null;
  private columns = "*";

  constructor(fake: FakeClient, table: string) {
    this.fake = fake;
    this.table = table;
  }

  select(columns: string): this {
    this.columns = columns;
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ op: "eq", column, value });
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filters.push({ op: "lt", column, value });
    return this;
  }

  order(
    column: string,
    opts?: { ascending?: boolean },
  ): this {
    this.orderBy = { column, ascending: opts?.ascending ?? true };
    return this;
  }

  limit(n: number): this {
    this.limitN = n;
    return this;
  }

  then(
    resolve: (value: SupabaseResponse) => void,
  ): void {
    this.fake.calls.push({
      table: this.table,
      columns: this.columns,
      filters: [...this.filters],
      order: this.orderBy,
      limit: this.limitN,
    });
    if (this.fake.errorTable === this.table) {
      resolve({ data: null, error: { message: "boom" } });
      return;
    }
    let rows = [...(this.fake.rows[this.table] ?? [])];
    for (const f of this.filters) {
      rows = rows.filter((r) => {
        const v = r[f.column];
        return f.op === "eq" ? v === f.value : typeof v === "string" && typeof f.value === "string" && v < f.value;
      });
    }
    if (this.orderBy) {
      const { column, ascending } = this.orderBy;
      rows.sort((a, b) => {
        const av = a[column];
        const bv = b[column];
        if (typeof av === "string" && typeof bv === "string") {
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        }
        if (typeof av === "number" && typeof bv === "number") {
          return ascending ? av - bv : bv - av;
        }
        return 0;
      });
    }
    if (this.limitN !== null) rows = rows.slice(0, this.limitN);
    resolve({ data: rows, error: null });
  }
}

type QueryCall = {
  table: string;
  columns: string;
  filters: Filter[];
  order: { column: string; ascending: boolean } | null;
  limit: number | null;
};

class FakeClient {
  calls: QueryCall[] = [];
  rows: Record<string, Row[]>;
  errorTable: string | null;

  constructor(rows: Record<string, Row[]>, errorTable: string | null = null) {
    this.rows = rows;
    this.errorTable = errorTable;
  }

  from(table: string): FakeQuery {
    return new FakeQuery(this, table);
  }
}

function asSupabaseClient(fake: unknown): SupabaseClient {
  return fake as unknown as SupabaseClient;
}

function holdingRow(
  accountId: string,
  date: string,
  symbol: string,
  valueCad: number,
): Row {
  return {
    account_id: accountId,
    snapshot_date: date,
    symbol,
    name: `${symbol} Corp.`,
    shares: 10,
    price: valueCad / 10,
    value: valueCad,
    currency: "CAD",
    value_cad: valueCad,
    weight: null,
    change_1y: null,
  };
}

function txRow(
  accountId: string,
  type: string,
  amountCad: number | null,
): Row {
  return {
    account_id: accountId,
    snaptrade_transaction_id: `tx-${type}-${amountCad}`,
    occurred_at: "2026-01-15T00:00:00Z",
    type,
    symbol: null,
    shares: null,
    amount: amountCad ?? 0,
    currency: "CAD",
    amount_cad: amountCad,
    description: null,
  };
}

// Canned world: a demo account WITH holdings on the LATEST date (must
// still be excluded), an empty TFSA, a Personal account, and the real
// TFSA with 4 holdings worth 100 + 200 + 300 + 400 = 1000.00.
// Hand-checked weights: 10 / 20 / 30 / 40. Dividends: 5.00 + 2.50.
function cannedRows(): Record<string, Row[]> {
  return {
    accounts: [
      { id: "acct-demo", nickname: "Demo TFSA", is_demo: true },
      { id: "acct-empty", nickname: "Empty TFSA", is_demo: false },
      { id: "acct-personal", nickname: "Personal", is_demo: false },
      { id: "acct-real", nickname: "Real TFSA", is_demo: false },
    ],
    holdings_snapshots: [
      holdingRow("acct-demo", "2026-12-03", "DEMO1", 999),
      holdingRow("acct-real", "2026-12-02", "FAKE1", 100),
      holdingRow("acct-real", "2026-12-02", "FAKE2", 200),
      holdingRow("acct-real", "2026-12-02", "FAKE3", 300),
      holdingRow("acct-real", "2026-12-02", "FAKE4", 400),
    ],
    transactions: [
      txRow("acct-real", "DIVIDEND", 5),
      txRow("acct-real", "DIVIDEND", 2.5),
      txRow("acct-real", "BUY", -100),
      txRow("acct-real", "CONTRIBUTION", 50),
    ],
  };
}

// --- Account selection + maths ---------------------------------------------

test("picks the real holdings account and excludes demo, empty TFSA and Personal", async () => {
  const fake = new FakeClient(cannedRows());
  const portfolio = await loadLivePortfolio(asSupabaseClient(fake));
  assert.ok(portfolio);
  assert.equal(portfolio.accountNickname, "Real TFSA");
  assert.equal(portfolio.asOf, "2026-12-02");
  // Total: 100 + 200 + 300 + 400 = 1000.00.
  assert.equal(portfolio.totalValue, 1000);
  assert.deepEqual(
    portfolio.holdings.map((h) => [h.symbol, h.valueCad, h.weight]),
    [
      ["FAKE1", 100, 10],
      ["FAKE2", 200, 20],
      ["FAKE3", 300, 30],
      ["FAKE4", 400, 40],
    ],
  );
  // Dividends: 5.00 + 2.50 = 7.50 (BUY and CONTRIBUTION ignored).
  assert.equal(portfolio.dividendsYtd, 7.5);
  // Room: hand-entered constants, contributed = total − left.
  assert.equal(portfolio.roomTotal, LIVE_CONTRIBUTION_ROOM_TOTAL);
  assert.equal(portfolio.roomLeft, LIVE_CONTRIBUTION_ROOM_LEFT);
  assert.equal(
    portfolio.totalContributed,
    LIVE_CONTRIBUTION_ROOM_TOTAL - LIVE_CONTRIBUTION_ROOM_LEFT,
  );
  // Only one snapshot date exists for this account.
  assert.equal(portfolio.hasPriorSnapshot, false);
});

test("demo account is excluded even when its snapshot is the latest", async () => {
  const fake = new FakeClient(cannedRows());
  const portfolio = await loadLivePortfolio(asSupabaseClient(fake));
  assert.ok(portfolio);
  // The demo row is dated 2026-12-03, newer than the real 2026-12-02.
  assert.notEqual(portfolio.asOf, "2026-12-03");
  assert.equal(portfolio.accountNickname, "Real TFSA");
});

test("accounts query filters is_demo = false", async () => {
  const fake = new FakeClient(cannedRows());
  await loadLivePortfolio(asSupabaseClient(fake));
  const accountsCall = fake.calls.find((c) => c.table === "accounts");
  assert.ok(accountsCall);
  assert.deepEqual(accountsCall.filters, [
    { op: "eq", column: "is_demo", value: false },
  ]);
});

test("weights round to 2 decimals", async () => {
  const rows = cannedRows();
  rows.holdings_snapshots = [
    holdingRow("acct-real", "2026-12-02", "FAKE1", 333.33),
    holdingRow("acct-real", "2026-12-02", "FAKE2", 666.67),
  ];
  const fake = new FakeClient(rows);
  const portfolio = await loadLivePortfolio(asSupabaseClient(fake));
  assert.ok(portfolio);
  // Total: 333.33 + 666.67 = 1000.00.
  assert.equal(portfolio.totalValue, 1000);
  assert.deepEqual(
    portfolio.holdings.map((h) => h.weight),
    [33.33, 66.67],
  );
});

test("hasPriorSnapshot is true once a second snapshot date exists", async () => {
  const rows = cannedRows();
  rows.holdings_snapshots.push(
    holdingRow("acct-real", "2026-12-01", "FAKE1", 90),
  );
  const fake = new FakeClient(rows);
  const portfolio = await loadLivePortfolio(asSupabaseClient(fake));
  assert.ok(portfolio);
  assert.equal(portfolio.asOf, "2026-12-02");
  assert.equal(portfolio.hasPriorSnapshot, true);
});

test("returns null when no real account has any holdings (honest empty state)", async () => {
  const rows = cannedRows();
  rows.holdings_snapshots = rows.holdings_snapshots.filter(
    (r) => r.account_id === "acct-demo",
  );
  const fake = new FakeClient(rows);
  assert.equal(await loadLivePortfolio(asSupabaseClient(fake)), null);
});

test("returns null when there are no non-demo accounts at all", async () => {
  const fake = new FakeClient({
    accounts: [{ id: "acct-demo", nickname: "Demo TFSA", is_demo: true }],
    holdings_snapshots: [],
    transactions: [],
  });
  assert.equal(await loadLivePortfolio(asSupabaseClient(fake)), null);
});

test("a Supabase error throws naming the query", async () => {
  const fake = new FakeClient(cannedRows(), "accounts");
  await assert.rejects(
    loadLivePortfolio(asSupabaseClient(fake)),
    /Live data load failed \(accounts\): boom/,
  );
});

test("a holding with a non-numeric value throws instead of rendering a wrong balance", async () => {
  const rows = cannedRows();
  rows.holdings_snapshots[1] = {
    ...rows.holdings_snapshots[1],
    value_cad: "100",
  };
  const fake = new FakeClient(rows);
  await assert.rejects(
    loadLivePortfolio(asSupabaseClient(fake)),
    /holdings_snapshots\.value_cad is not a number/,
  );
});

// --- Mode switch -------------------------------------------------------------

function withEnv(
  vars: Record<string, string | undefined>,
  fn: () => void,
): void {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

const LIVE_ENV = {
  DEMO_MODE: "false",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "FAKE-ANON-KEY",
};

test("live mode only when DEMO_MODE=false AND both Supabase vars are present", () => {
  withEnv(LIVE_ENV, () => assert.equal(isLiveDashboardMode(), true));
});

test("demo mode when DEMO_MODE=true", () => {
  withEnv({ ...LIVE_ENV, DEMO_MODE: "true" }, () =>
    assert.equal(isLiveDashboardMode(), false),
  );
});

test("demo mode when DEMO_MODE is unset (safe default)", () => {
  withEnv(
    {
      DEMO_MODE: undefined,
      NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "FAKE-ANON-KEY",
    },
    () => assert.equal(isLiveDashboardMode(), false),
  );
});

test("demo mode when a Supabase var is missing", () => {
  withEnv({ ...LIVE_ENV, NEXT_PUBLIC_SUPABASE_URL: undefined }, () =>
    assert.equal(isLiveDashboardMode(), false),
  );
  withEnv({ ...LIVE_ENV, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined }, () =>
    assert.equal(isLiveDashboardMode(), false),
  );
});

// --- loadLivePortfolioFromEnv --------------------------------------------------

test("loadLivePortfolioFromEnv names the missing env var", async () => {
  await withEnvAsync(
    {
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "x",
    },
    async () => {
      await assert.rejects(
        loadLivePortfolioFromEnv(),
        /Missing env var NEXT_PUBLIC_SUPABASE_URL/,
      );
    },
  );
  // The live loader reads with the anon key — it fails naming that
  // var (before any network call) when it is absent, and never reads
  // the service key, which is sync-only.
  await withEnvAsync(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
    },
    async () => {
      await assert.rejects(
        loadLivePortfolioFromEnv(),
        /Missing env var NEXT_PUBLIC_SUPABASE_ANON_KEY/,
      );
    },
  );
});

async function withEnvAsync(
  vars: Record<string, string | undefined>,
  fn: () => Promise<void>,
): Promise<void> {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    await fn();
  } finally {
    for (const key of Object.keys(saved)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}
