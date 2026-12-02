// Minimal env loading for the Node scripts (seed, sync).
// Next.js loads .env.local automatically inside `next dev` / `next build`,
// but plain `node scripts/*.ts` does not — so the scripts load it here.
//
// Security: values are never logged, only variable NAMES. A missing variable
// is reported by name so the user knows what to add to .env.local.
// This loader never writes anything and never overwrites variables already
// set in the shell.

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export function loadEnvFile(fileName = ".env.local"): void {
  const path = join(process.cwd(), fileName);
  if (!existsSync(path)) return;
  const lines = readFileSync(path, "utf8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

/** Return the value of a required env var, or throw naming the missing var. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing env var ${name} — add it to .env.local (see .env.example). ` +
        `The name is the only thing ever printed; values are never logged.`,
    );
  }
  return value;
}

/** Return the value of an optional env var, or the fallback when unset/empty. */
export function optionalEnv(name: string, fallback: string): string {
  const value = process.env[name];
  return value ? value : fallback;
}
