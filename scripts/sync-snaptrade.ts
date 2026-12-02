// SnapTrade sync — CLI entry point (Day 2, SKELETON).
// Pulls holdings and transactions read-only from the linked Wealthsimple
// TFSA and upserts them into the Day 2 schema.
//
//   npm run sync
//   npm run sync -- --snapshot-date 2026-12-02 --usd-cad 1.426
//
// Right now this is a SKELETON: the config is validated, the plan is
// printed, and the run stops at the auth wall (lib/snaptrade.ts
// buildAuthHeaders() is not implemented yet), so NO network call is made
// and nothing is written anywhere. Once auth is filled in from the
// SnapTrade docs, this same command runs the real sync.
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
  SnapTradeNotWiredError,
  syncAccount,
  type SyncDb,
} from "../lib/snaptrade.ts";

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
        "Link your Wealthsimple TFSA on SnapTrade's connection screen " +
        "first, then put the userId/userSecret pair in .env.local.",
    );
    process.exit(1);
  }

  const client = new SnapTradeClient(config);
  const db: SyncDb = {
    // Stub until the Supabase client plugs in (Day 6 / project exists).
    upsert: async (table: string, rows: unknown[]) => {
      console.error(`[stub db] would upsert ${rows.length} rows into ${table}`);
    },
  };

  console.error("Sync plan (Day 2 skeleton — no network calls yet):");
  console.error(`  1. List SnapTrade accounts for the linked user`);
  console.error(`  2. Pull positions + transactions for each TFSA account`);
  console.error(`  3. Map to holdings_snapshots / transactions rows`);
  console.error(`  4. Upsert into Postgres (snapshot date ${snapshotDate})`);
  console.error("");

  try {
    const accounts = await client.listAccounts();
    // listAccounts throws SnapTradeNotWiredError until auth is implemented,
    // so reaching here means auth is wired — run the real sync.
    for (const account of accounts) {
      const result = await syncAccount(
        client,
        db,
        account.id,
        snapshotDate,
        usdToCad,
      );
      console.error(
        `Synced account ${account.id}: ${result.holdings} holdings, ` +
          `${result.transactions} transactions.`,
      );
    }
  } catch (err) {
    if (err instanceof SnapTradeNotWiredError) {
      console.error(
        "Stopped at the auth wall (expected for the Day 2 skeleton):",
      );
      console.error(`  ${(err as Error).message}`);
      console.error(
        "Next step: implement buildAuthHeaders() in lib/snaptrade.ts " +
          "from the SnapTrade docs, then this command runs the real sync.",
      );
      return;
    }
    throw err;
  }
}

main().catch((err: unknown) => {
  console.error(`Sync failed: ${(err as Error).message}`);
  process.exit(1);
});
