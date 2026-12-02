// Shared display formatting for TFSA Pulse dashboard pages.
// Pure helpers only — no I/O, no secrets.

/** Format a number as Canadian dollars, e.g. 18420.55 -> "$18,420.55". */
export function fmtCad(n: number): string {
  return n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

/**
 * Format a decimal return (0.0654) as a percent string with 2 decimals,
 * e.g. 0.0654 -> "6.54%". Pass a signed value to keep the sign.
 */
export function fmtPct(decimal: number): string {
  return `${(decimal * 100).toFixed(2)}%`;
}
