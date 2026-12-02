// SnapTrade sync — CLI entry point.
// Pulls holdings and transactions read-only from the linked Wealthsimple
// TFSA and upserts them into the Day 2 schema.
//
//   npm run sync
//   npm run sync -- --snapshot-date 2026-12-02 --usd-cad 1.426
//
// Personal mode (lib/snaptrade.ts): the Personal API key IS the user —
// no register step, no userId/userSecret. Link Wealthsimple in the
// SnapTrade Dashboard first (that link already belongs to this key);
// the sync then sees it. Auth is wired (lib/snaptrade.ts, from the
// SnapTrade docs): with DEMO_MODE=false and the env vars set, this
// makes REAL network calls to api.snaptrade.com and writes to Supabase
// (lib/supabase-db.ts). With no keys it fails fast naming the missing
// variable.
//
// Guards:
//   - Refuses to run in demo mode (DEMO_MODE=true): the demo runs on the
//     seed script (scripts/seed-demo.ts), never on a brokerage.
//   - Credentials come from env vars only; only variable NAMES are ever
//     printed, never values.

import { loadEnvFile } from "../lib/env.ts";
import {
  loadSnapTradeConfig,
  SnapTradeClient,
  syncAccount,
} from "../lib/snaptrade.ts";
import {
  createSupabaseClient,
  createSupabaseSyncDb,
  ensureAccount,
  loadSupabaseDbConfig,
} from "../lib/supabase-db.ts";

loadEnvFile();

const DEMO_MODE = process.env.DEMO_MODE ?? "true";
if (DEMO_MODE === "true") {
  console.error(
    "Refusing to run: DEMO_MODE=true. The sync pulls REAL brokerage data, " +
      "so it only runs in real mode. For demo data use the seed script " +
      "(npm run seed). Set DEMO_MODE=false in .env.local once your " +
      "SnapTrade account is linked.",
  );
  process.exit(1);
}

function flagValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

const snapshotDate =
  flagValue("--snapshot-date") ?? new Date().toISOString().slice(0, 10);
// Placeholder until Day 3 pulls the real Bank of Canada rate.
const usdToCad = Number(flagValue("--usd-cad") ?? "1.426");

async function main(): Promise<void> {
  let config;
  try {
    config = loadSnapTradeConfig();
  } catch (err) {
    console.error(
      `Sync cannot start: ${(err as Error).message}\n` +
        "Link your Wealthsimple TFSA in the SnapTrade Dashboard first, " +
        "then put SNAPRADE_CLIENT_ID and SNAPRADE_CONSUMER_KEY in .env.local.",
    );
    process.exit(1);
  }

  const client = new SnapTradeClient(config);
  let supabase;
  try {
    supabase = createSupabaseClient(loadSupabaseDbConfig());
  } catch (err) {
    console.error(
      `Sync cannot start: ${(err as Error).message}\n` +
        "Put NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY " +
        "in .env.local (Supabase dashboard → Settings → API Keys — " +
        "the service key is the Secret key).",
    );
    process.exit(1);
  }
  const db = createSupabaseSyncDb(supabase);

  console.error("Sync plan (real mode — network calls to api.snaptrade.com):");
  console.error(`  1. List SnapTrade accounts for the Personal key`);
  console.error(`  2. Upsert each account into Postgres (accounts table)`);
  console.error(`  3. Pull positions + transactions for each TFSA account`);
  console.error(`  4. Map to holdings_snapshots / transactions rows`);
  console.error(`  5. Upsert into Postgres (snapshot date ${snapshotDate})`);
  console.error("");

  const accounts = await client.listAccounts();
  if (accounts.length === 0) {
    console.error(
      "No investment accounts found for this Personal key. Check " +
        "the Wealthsimple link in the SnapTrade Dashboard, then run " +
        "the sync again.",
    );
    return;
  }
  for (const account of accounts) {
    // Holdings/transactions reference accounts(id), not the SnapTrade id.
    const accountUuid = await ensureAccount(supabase, account);
    const result = await syncAccount(
      client,
      db,
      account.id,
      accountUuid,
      snapshotDate,
      usdToCad,
    );
    console.error(
      `Synced account ${account.id}: ${result.holdings} holdings, ` +
        `${result.transactions} transactions.`,
    );
  }
}

main().catch((err: unknown) => {
  console.error(`Sync failed: ${(err as Error).message}`);
  process.exit(1);
});
