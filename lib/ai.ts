// AI layer — TFSA Pulse, Day 5.
//
// Weekly insight via the Claude (Anthropic) Messages API, called directly
// with fetch — no new SDK dependency.
//
// Security rules (see CLAUDE.md):
//   - Never write secrets into code, logs, tests or fixtures; the API key
//     is read from env vars only (ANTHROPIC_API_KEY).
//   - Never send account numbers or personal identifiers to the Claude
//     API — only holdings (symbols, names, values, weights) and numbers.
//   - Demo mode (DEMO_MODE=true, or no key in env) returns a canned
//     insight built from the real demo numbers. No network call is made.
//   - Any live-API error is caught and returned as a graceful failure
//     message, never thrown.

import { DEMO_MONTHLY_RETURNS, DEMO_PORTFOLIO } from "./demo-data.ts";
import { fmtCad } from "./format.ts";
import { getDemoHoldings } from "./holdings.ts";
import {
  benchmarkComparison,
  benchmarkReturn,
  timeWeightedReturn,
} from "./performance.ts";

export const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";

/** Default model used when ANTHROPIC_MODEL is not set. */
export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-5";

/** Anthropic API version header required by the Messages API. */
export const ANTHROPIC_VERSION = "2023-06-01";

/**
 * System prompt for every AI call in TFSA Pulse. Informational only:
 * no personalized advice, no buy/sell recommendations, cite the numbers
 * used, plain language a planner can review before a meeting.
 */
export const AI_SYSTEM_PROMPT =
  "You are the AI analyst for TFSA Pulse, a dashboard that shows a " +
  "self-directed TFSA holder how their account is doing versus a " +
  "benchmark and how much contribution room they have left. " +
  "Informational only: give no personalized financial advice and no " +
  "buy, sell, or hold recommendations. " +
  "Cite the numbers you use (returns, benchmark, contribution room, " +
  "dividends) so a planner can check them. " +
  "Use plain language a non-expert can follow. " +
  "Never ask for, repeat, or invent account numbers or personal " +
  "identifiers — work only with the holdings and numbers provided.";

/** The demo-mode label shown whenever an insight was not generated live. */
export const DEMO_INSIGHT_LABEL = "Demo insight — not generated live";

/** True only when a live API call is allowed: a key exists and demo mode is off. */
export function isLiveMode(): boolean {
  return (
    Boolean(process.env.ANTHROPIC_API_KEY) &&
    process.env.DEMO_MODE !== "true"
  );
}

/** Model from env, falling back to the default. Never logs the key. */
export function getAnthropicModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL;
}

export type WeeklyInsight = {
  /** Plain-language insight text, 3–5 sentences. */
  text: string;
  /** True when this is the canned demo insight, not a live generation. */
  demo: boolean;
  /** Where the text came from: canned demo, live API, or a handled API error. */
  source: "demo-canned" | "live" | "error";
};

/**
 * The numbers the AI layer works with — holdings and figures only.
 * No account numbers, no personal identifiers, ever.
 */
export function buildInsightContext(): string {
  const p = DEMO_PORTFOLIO;
  const holdings = getDemoHoldings();
  const outperformance1y = (p.timeWeightedReturn1y - p.benchmarkReturn1y).toFixed(1);
  const portfolio6m = timeWeightedReturn(
    DEMO_MONTHLY_RETURNS.map((m) => m.portfolio / 100),
  );
  const xeqtCloses = DEMO_MONTHLY_RETURNS.reduce<number[]>(
    (closes, m) => {
      closes.push(closes[closes.length - 1] * (1 + m.xeqt / 100));
      return closes;
    },
    [100],
  );
  const comparison6m = benchmarkComparison(portfolio6m, benchmarkReturn(xeqtCloses));
  const holdingLines = holdings
    .map((h) => `- ${h.symbol} (${h.name}): ${fmtCad(h.value)}, ${h.weight}% of portfolio`)
    .join("\n");
  return [
    `Portfolio value: ${fmtCad(p.totalValue)}; contributed: ${fmtCad(p.totalContributed)}.`,
    `1-year time-weighted return: ${p.timeWeightedReturn1y}% vs XEQT ${p.benchmarkReturn1y}% (outperformance ${outperformance1y} percentage points).`,
    `6-month time-weighted return: ${(comparison6m.portfolio * 100).toFixed(2)}% vs XEQT ${(comparison6m.benchmark * 100).toFixed(2)}% (outperformance ${(comparison6m.outperformance * 100).toFixed(2)} points).`,
    `Dividends year-to-date: ${fmtCad(p.dividendsYtd)}.`,
    `Contribution room left: ${fmtCad(p.contributionRoom)} of ${fmtCad(p.contributionRoomTotal)} total (hand-entered; CRA has no API). Over-contributing costs 1% per month.`,
    `Holdings:\n${holdingLines}`,
  ].join("\n");
}

/**
 * Canned demo insight, built from the real demo numbers (not hardcoded
 * prose around invented figures). 5 sentences, informational only,
 * no buy/sell advice.
 */
export function cannedWeeklyInsight(): WeeklyInsight {
  const p = DEMO_PORTFOLIO;
  const holdings = getDemoHoldings();
  const largest = holdings.reduce((a, b) => (b.value > a.value ? b : a));
  const outperformance1y = (p.timeWeightedReturn1y - p.benchmarkReturn1y).toFixed(1);
  const text =
    `Your TFSA returned ${p.timeWeightedReturn1y}% over the past year on a time-weighted basis, beating XEQT's ${p.benchmarkReturn1y}% by ${outperformance1y} percentage points. ` +
    `Over the last six months the lead was smaller but still positive, at 6.54% versus 4.99% for XEQT. ` +
    `You received ${fmtCad(p.dividendsYtd)} in dividends so far this year, and your largest holding is ${largest.symbol} at ${largest.weight}% of the portfolio (${fmtCad(largest.value)}). ` +
    `You still have ${fmtCad(p.contributionRoom)} of contribution room left out of ${fmtCad(p.contributionRoomTotal)} total, so there is room to add more before the 1%-per-month over-contribution penalty could apply. ` +
    `This is a plain-language summary of the numbers above, not a recommendation to buy or sell anything.`;
  return { text, demo: true, source: "demo-canned" };
}

/** Minimal shape of an Anthropic Messages API success response. */
type AnthropicResponse = {
  content?: Array<{ type?: string; text?: string }>;
};

/** Extract the first text block from a Messages API response. */
export function extractResponseText(data: AnthropicResponse): string {
  const block = data.content?.find((b) => b.type === "text" && b.text);
  return block?.text?.trim() ?? "";
}

/**
 * One Messages API call. `tools` is omitted for plain completions (weekly
 * insight) and passed for the Ask tool-use loop (lib/ask.ts).
 * Throws on HTTP errors and network failures; callers catch and degrade.
 */
export async function callClaude(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  tools?: Array<{
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  }>,
): Promise<AnthropicResponse> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("callClaude: no ANTHROPIC_API_KEY in env.");
  }
  const res = await fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: getAnthropicModel(),
      max_tokens: 1024,
      system: AI_SYSTEM_PROMPT,
      tools,
      messages,
    }),
  });
  if (!res.ok) {
    // Never include the key or the raw body in the error; status only.
    throw new Error(`Anthropic API error: HTTP ${res.status}.`);
  }
  return (await res.json()) as AnthropicResponse;
}

/**
 * Weekly insight. Demo mode (or no key) returns the canned insight.
 * Live mode calls the API with holdings and numbers only; any API error
 * is caught and returned as a graceful failure message, never thrown.
 */
export async function getWeeklyInsight(): Promise<WeeklyInsight> {
  if (!isLiveMode()) {
    return cannedWeeklyInsight();
  }
  try {
    const data = await callClaude([
      {
        role: "user",
        content:
          "Write a weekly insight for this TFSA, 3–5 sentences, plain " +
          "language, citing the numbers below. Informational only — no " +
          "buy/sell recommendations.\n\n" +
          buildInsightContext(),
      },
    ]);
    const text = extractResponseText(data);
    if (!text) {
      throw new Error("Anthropic API returned no text.");
    }
    return { text, demo: false, source: "live" };
  } catch {
    // Graceful failure: never crash the page. Numbers come from the demo
    // data, not hardcoded, so this stays true if the demo changes.
    const p = DEMO_PORTFOLIO;
    return {
      text:
        "The weekly insight couldn't be generated right now — the AI " +
        "service didn't respond. Your numbers are unchanged: the TFSA " +
        `returned ${p.timeWeightedReturn1y}% over the past year versus ` +
        `${p.benchmarkReturn1y}% for XEQT, with ` +
        `${fmtCad(p.contributionRoom)} of contribution room left. ` +
        "Please try again later.",
      demo: false,
      source: "error",
    };
  }
}
