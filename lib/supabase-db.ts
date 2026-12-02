// Supabase database plug-in for the SnapTrade sync (scripts/sync-snaptrade.ts).
//
// Creates the real Supabase client from env vars and implements the SyncDb
// interface from lib/snaptrade.ts, plus ensureAccount() — the step that
// turns a SnapTrade brokerage account id into the Postgres accounts row it
// belongs to. The sync maps SnapTrade rows to schema rows; this file is
// the only place that talks to Postgres.
//
// Conflict targets match the Day 2 migration / seed exactly:
//   - holdings_snapshots: unique (account_id, snapshot_date, symbol)
//   - transactions: unique (snaptrade_transaction_id)
//   - accounts: unique (snaptrade_account_id)
//
// Caveat: a transaction with a null snaptrade_transaction_id can never
// match the unique index (Postgres treats NULLs as distinct), so it is
// inserted again on every sync. Real SnapTrade transactions carry an id;
// null ids only occur on demo/hand-entered rows, which the sync never
// produces.
//
// Security: env vars only, values never logged. No RLS is enabled on the
// project's tables, so the anon key can write — that is this project's
// current setup, not a recommendation for a multi-user app.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "./env.ts";
import type { SnapTradeAccount, SyncDb } from "./snaptrade.ts";

export type SupabaseDbConfig = {
  url: string;
  anonKey: string;
};

export function loadSupabaseDbConfig(): SupabaseDbConfig {
  return {
    url: requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    anonKey: requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  };
}

export function createSupabaseClient(
  config: SupabaseDbConfig,
): SupabaseClient {
  return createClient(config.url, config.anonKey);
}

const HOLDINGS_CONFLICT = "account_id,snapshot_date,symbol";
const TRANSACTIONS_CONFLICT = "snaptrade_transaction_id";
const ACCOUNTS_CONFLICT = "snaptrade_account_id";

/**
 * The SyncDb the sync job writes through: upsert holdings_snapshots and
 * transactions with the seed's conflict targets. Any other table is a
 * programming error, not a silent no-op.
 */
export function createSupabaseSyncDb(client: SupabaseClient): SyncDb {
  return {
    async upsert(table: string, rows: unknown[]): Promise<void> {
      const onConflict =
        table === "holdings_snapshots"
          ? HOLDINGS_CONFLICT
          : table === "transactions"
            ? TRANSACTIONS_CONFLICT
            : null;
      if (onConflict === null) {
        throw new Error(
          `No upsert rule for table ${table} — the sync only writes ` +
            `holdings_snapshots and transactions.`,
        );
      }
      const { error } = await client
        .from(table)
        .upsert(rows, { onConflict });
      if (error) {
        throw new Error(
          `Supabase upsert into ${table} failed: ${error.message}`,
        );
      }
    },
  };
}

/**
 * Upsert the accounts row for a SnapTrade brokerage account (matched on
 * snaptrade_account_id) and return its Postgres id (uuid). Holdings and
 * transactions reference accounts(id), not the SnapTrade id, so the sync
 * resolves this first and passes the uuid to syncAccount.
 *
 * Field mapping from the /accounts/all ConnectionAccount shape:
 * nickname is `display_name` (what the user or institution calls the
 * account) falling back to the masked number. `provider` is the literal
 * "wealthsimple": ConnectionAccount carries no human-readable
 * institution name (only an `institution_id` UUID), and this sync is
 * Wealthsimple-only by design.
 */
export async function ensureAccount(
  client: SupabaseClient,
  account: SnapTradeAccount,
): Promise<string> {
  const { data, error } = await client
    .from("accounts")
    .upsert(
      {
        snaptrade_account_id: account.id,
        provider: "wealthsimple",
        nickname:
          account.display_name ?? account.masked_account_number ?? "TFSA",
        currency: "CAD",
        contribution_room_total: null,
        is_demo: false,
      },
      { onConflict: ACCOUNTS_CONFLICT },
    )
    .select("id")
    .single();
  if (error) {
    throw new Error(`Supabase upsert into accounts failed: ${error.message}`);
  }
  if (!data) {
    throw new Error(
      `Supabase upsert into accounts returned no row for SnapTrade ` +
        `account ${account.id}.`,
    );
  }
  return data.id;
}
