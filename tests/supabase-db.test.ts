// Tests for the Supabase database plug-in (lib/supabase-db.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
// The Supabase client is faked: no test ever hits a real Supabase
// project. All values are fake. What is checked:
//   - upsert() calls from() with the right table and the conflict
//     target from the Day 2 migration / seed, and throws on a
//     Supabase error or an unknown table.
//   - ensureAccount() upserts the accounts row (matched on
//     snaptrade_account_id) and returns its Postgres id, with the
//     right defaults, and throws when the upsert errors or returns
//     no row.
//   - loadSupabaseDbConfig() reads the two env vars and names the
//     missing one.

import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseClient,
  createSupabaseSyncDb,
  ensureAccount,
  loadSupabaseDbConfig,
} from "../lib/supabase-db.ts";
import type { SnapTradeAccount } from "../lib/snaptrade.ts";

// --- Fake Supabase client. -----------------------------------------------
// Records upsert calls and returns a canned response. The upsert result
// is awaitable (plain upsert path) and has .select().single() (the
// ensureAccount path), matching the real query builder's shape.

type UpsertCall = {
  table: string;
  rows: unknown;
  onConflict: string;
};

type FakeResponse = {
  data: { id: string } | null;
  error: { message: string } | null;
};

function makeFakeClient(response: FakeResponse) {
  const calls: UpsertCall[] = [];
  const client = {
    calls,
    from(table: string) {
      return {
        upsert(rows: unknown, opts: { onConflict: string }) {
          calls.push({ table, rows, onConflict: opts.onConflict });
          return {
            select(_columns: string) {
              return {
                single: async (): Promise<FakeResponse> => response,
              };
            },
            then(resolve: (value: FakeResponse) => void) {
              resolve(response);
            },
          };
        },
      };
    },
  };
  return client;
}

function asSupabaseClient(fake: unknown): SupabaseClient {
  return fake as unknown as SupabaseClient;
}

const OK: FakeResponse = { data: null, error: null };

const ACCOUNT: SnapTradeAccount = {
  kind: "investment",
  id: "snap-acct-1",
  display_name: "TFSA",
  masked_account_number: "****1234",
};

// --- createSupabaseSyncDb --------------------------------------------------

test("upsert holdings_snapshots uses the (account_id, snapshot_date, symbol) conflict target", async () => {
  const fake = makeFakeClient(OK);
  const db = createSupabaseSyncDb(asSupabaseClient(fake));
  const rows = [{ account_id: "uuid-1", snapshot_date: "2026-12-02", symbol: "XEQT" }];
  await db.upsert("holdings_snapshots", rows);
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].table, "holdings_snapshots");
  assert.equal(fake.calls[0].onConflict, "account_id,snapshot_date,symbol");
  assert.deepEqual(fake.calls[0].rows, rows);
});

test("upsert transactions uses the snaptrade_transaction_id conflict target", async () => {
  const fake = makeFakeClient(OK);
  const db = createSupabaseSyncDb(asSupabaseClient(fake));
  await db.upsert("transactions", [{ snaptrade_transaction_id: "tx-1" }]);
  assert.equal(fake.calls[0].table, "transactions");
  assert.equal(fake.calls[0].onConflict, "snaptrade_transaction_id");
});

test("upsert an unknown table throws naming the table", async () => {
  const fake = makeFakeClient(OK);
  const db = createSupabaseSyncDb(asSupabaseClient(fake));
  await assert.rejects(
    db.upsert("benchmarks", []),
    /No upsert rule for table benchmarks/,
  );
  assert.equal(fake.calls.length, 0);
});

test("upsert throws with the Supabase error message", async () => {
  const fake = makeFakeClient({ data: null, error: { message: "boom" } });
  const db = createSupabaseSyncDb(asSupabaseClient(fake));
  await assert.rejects(
    db.upsert("transactions", []),
    /Supabase upsert into transactions failed: boom/,
  );
});

// --- ensureAccount ----------------------------------------------------------

test("ensureAccount upserts the accounts row and returns its id", async () => {
  const fake = makeFakeClient({ data: { id: "uuid-abc" }, error: null });
  const id = await ensureAccount(asSupabaseClient(fake), ACCOUNT);
  assert.equal(id, "uuid-abc");
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].table, "accounts");
  assert.equal(fake.calls[0].onConflict, "snaptrade_account_id");
  const row = fake.calls[0].rows as Record<string, unknown>;
  assert.equal(row.snaptrade_account_id, "snap-acct-1");
  assert.equal(row.provider, "wealthsimple");
  assert.equal(row.nickname, "TFSA");
  assert.equal(row.currency, "CAD");
  assert.equal(row.contribution_room_total, null);
  assert.equal(row.is_demo, false);
});

test("ensureAccount defaults provider to wealthsimple and nickname to TFSA", async () => {
  const fake = makeFakeClient({ data: { id: "uuid-abc" }, error: null });
  await ensureAccount(asSupabaseClient(fake), {
    kind: "investment",
    id: "snap-acct-2",
  });
  const row = fake.calls[0].rows as Record<string, unknown>;
  assert.equal(row.provider, "wealthsimple");
  assert.equal(row.nickname, "TFSA");
});

test("ensureAccount throws on a Supabase error", async () => {
  const fake = makeFakeClient({ data: null, error: { message: "denied" } });
  await assert.rejects(
    ensureAccount(asSupabaseClient(fake), ACCOUNT),
    /Supabase upsert into accounts failed: denied/,
  );
});

test("ensureAccount throws when no row comes back", async () => {
  const fake = makeFakeClient({ data: null, error: null });
  await assert.rejects(
    ensureAccount(asSupabaseClient(fake), ACCOUNT),
    /returned no row for SnapTrade account snap-acct-1/,
  );
});

// --- loadSupabaseDbConfig ---------------------------------------------------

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

test("loadSupabaseDbConfig reads the URL and the service key", () => {
  withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "FAKE-SERVICE-KEY",
    },
    () => {
      const config = loadSupabaseDbConfig();
      assert.equal(config.url, "https://example.invalid");
      assert.equal(config.serviceKey, "FAKE-SERVICE-KEY");
    },
  );
});

test("loadSupabaseDbConfig names the missing var", () => {
  withEnv(
    { NEXT_PUBLIC_SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: "x" },
    () => {
      assert.throws(
        () => loadSupabaseDbConfig(),
        /Missing env var NEXT_PUBLIC_SUPABASE_URL/,
      );
    },
  );
  withEnv(
    { NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid", SUPABASE_SERVICE_ROLE_KEY: undefined },
    () => {
      assert.throws(
        () => loadSupabaseDbConfig(),
        /Missing env var SUPABASE_SERVICE_ROLE_KEY/,
      );
    },
  );
});

test("loadSupabaseDbConfig does not fall back to the anon key", () => {
  // The anon key is for dashboard reads only; the sync must fail
  // without the service key even when the anon key is present.
  withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "FAKE-ANON-KEY",
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    },
    () => {
      assert.throws(
        () => loadSupabaseDbConfig(),
        /Missing env var SUPABASE_SERVICE_ROLE_KEY/,
      );
    },
  );
});

test("createSupabaseClient builds the sync client with the service key", () => {
  // Construction makes no network call. The client exposes the key
  // it was built with at runtime, but the fields are protected in
  // the installed types, so the assertion reads them through a
  // test-only structural cast. This pins the split: sync = service key.
  const client = createSupabaseClient({
    url: "https://example.invalid",
    serviceKey: "FAKE-SERVICE-KEY",
  });
  const exposed = client as unknown as {
    supabaseUrl: string;
    supabaseKey: string;
  };
  assert.equal(exposed.supabaseUrl, "https://example.invalid");
  assert.equal(exposed.supabaseKey, "FAKE-SERVICE-KEY");
});
