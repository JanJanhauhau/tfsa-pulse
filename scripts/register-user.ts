// Register one SnapTrade user and print its Connection Portal URL.
// One-time setup for the local live sync.
//
//   npm run register
//
// Needs SNAPRADE_CLIENT_ID and SNAPRADE_CONSUMER_KEY in .env.local (and
// DEMO_MODE=false — registering a user is a real-mode action). Prints:
//   - the generated userId and the once-generated userSecret
//   - the exact .env.local lines to add (SNAPRADE_USER_ID /
//     SNAPRADE_USER_SECRET) — add them right away; SnapTrade never
//     shows the secret again
//   - the Connection Portal URL (expires in 5 minutes) — open it in a
//     browser and link Wealthsimple (read-only) there
//
// The secret is printed to the terminal only. This script never writes
// it to any file. Never paste it into chat, email or a ticket either.
//
// Guards:
//   - Refuses to run in demo mode (DEMO_MODE=true).
//   - Credentials come from env vars only; only variable NAMES are ever
//     printed, never values — except the userSecret above, which the
//     user must copy into .env.local themselves.

import { loadEnvFile } from "../lib/env.ts";
import { loadSnapTradeConfig, SnapTradeClient } from "../lib/snaptrade.ts";
import {
  envLocalLines,
  registerSnapTradeUser,
} from "../lib/register-user.ts";

loadEnvFile();

const DEMO_MODE = process.env.DEMO_MODE ?? "true";
if (DEMO_MODE === "true") {
  console.error(
    "Refusing to run: DEMO_MODE=true. Registering a SnapTrade user is a " +
      "real-mode action. Set DEMO_MODE=false in .env.local first (with " +
      "SNAPRADE_CLIENT_ID and SNAPRADE_CONSUMER_KEY filled in), then run " +
      "npm run register again.",
  );
  process.exit(1);
}

if (process.env.SNAPRADE_USER_ID || process.env.SNAPRADE_USER_SECRET) {
  console.error(
    "Warning: SNAPRADE_USER_ID or SNAPRADE_USER_SECRET is already set. " +
      "This will register a NEW SnapTrade user; the old user (and any " +
      "brokerage link on it) will not carry over. If you already have a " +
      "working pair, stop here — you do not need to run this again.",
  );
}

async function main(): Promise<void> {
  let baseConfig;
  try {
    baseConfig = loadSnapTradeConfig();
  } catch (err) {
    console.error(
      `Cannot register a SnapTrade user: ${(err as Error).message}`,
    );
    process.exit(1);
  }

  const result = await registerSnapTradeUser(
    baseConfig,
    (config) => new SnapTradeClient(config),
  );

  console.log("SnapTrade user registered.");
  console.log(`  userId: ${result.userId}`);
  console.log(`  userSecret: ${result.userSecret}`);
  console.log("");
  console.log(
    "Add these two lines to .env.local — the secret is shown once, " +
      "save it now:",
  );
  console.log(envLocalLines(result));
  console.log("");
  console.log(
    "Open this Connection Portal URL in your browser (it expires in " +
      "5 minutes) and link Wealthsimple (read-only):",
  );
  console.log(`  ${result.portalUrl}`);
  console.log("");
  console.log("Then run: npm run sync");
}

main().catch((err: unknown) => {
  console.error(`Register failed: ${(err as Error).message}`);
  process.exit(1);
});
