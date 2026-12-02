// "Ask my portfolio" chat — TFSA Pulse, Day 5.
//
// Three READ-ONLY tools, each a pure function over the demo data. The
// tools never trade, never write, and never see account numbers or
// personal identifiers — holdings and numbers only (see CLAUDE.md).
//
// askPortfolio(question):
//   1. Guardrails first — trading instructions and personalized-advice
//      requests are refused, in demo mode and live mode alike.
//   2. Demo mode (no key, or DEMO_MODE=true): answer deterministically
//      WITHOUT an LLM — match the question to the relevant tool(s) by
//      keyword, run them, compose a plain-language answer citing the
//      numbers.
//   3. Live mode (key present and DEMO_MODE=false): real tool-use loop
//      against the Anthropic Messages API — send tools, execute returned
//      tool calls locally, send results back, return the final text.
//      Code only; it does not run here because no key exists.
//
// Every answer ends with: "Informational only — not financial advice."

import { DEMO_MONTHLY_RETURNS, DEMO_PORTFOLIO } from "./demo-data.ts";
import { fmtCad } from "./format.ts";
import { getDemoHoldings } from "./holdings.ts";
import {
  benchmarkComparison,
  benchmarkReturn,
  timeWeightedReturn,
} from "./performance.ts";
import { AI_SYSTEM_PROMPT, callClaude, isLiveMode } from "./ai.ts";

/** Appended to every answer, including refusals. */
export const DISCLAIMER = "Informational only — not financial advice.";

/** Append the disclaimer line to an answer (once). */
function withDisclaimer(text: string): string {
  const trimmed = text.trim();
  if (trimmed.endsWith(DISCLAIMER)) return trimmed;
  return `${trimmed}\n\n${DISCLAIMER}`;
}

// ---------------------------------------------------------------------------
// The three read-only tools
// ---------------------------------------------------------------------------

export type HoldingToolResult = {
  holdings: Array<{
    symbol: string;
    name: string;
    value: number;
    weight: number;
  }>;
  totalValue: number;
  largest: { symbol: string; name: string; value: number; weight: number };
};

/** Symbols, names, values and weights of the demo holdings. */
export function getHoldings(): HoldingToolResult {
  const holdings = getDemoHoldings().map((h) => ({
    symbol: h.symbol,
    name: h.name,
    value: h.value,
    weight: h.weight,
  }));
  const totalValue = round2(holdings.reduce((acc, h) => acc + h.value, 0));
  const largest = holdings.reduce((a, b) => (b.value > a.value ? b : a));
  return { holdings, totalValue, largest };
}

export type PerformanceToolResult = {
  /** 1-year time-weighted return, percent (9.4). */
  twr1yPct: number;
  /** XEQT 1-year return, percent (7.1). */
  benchmark1yPct: number;
  /** 1-year outperformance, percentage points (2.3). */
  outperformance1yPts: number;
  /** 6-month time-weighted return, percent, computed (6.54). */
  twr6mPct: number;
  /** XEQT 6-month return, percent, computed (4.99). */
  benchmark6mPct: number;
  /** 6-month outperformance, percentage points, computed (1.56). */
  outperformance6mPts: number;
  /** Dividends year-to-date, CAD. */
  dividendsYtd: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 1-year and 6-month returns vs XEQT, plus dividends YTD. */
export function getPerformance(): PerformanceToolResult {
  const p = DEMO_PORTFOLIO;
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
  return {
    twr1yPct: p.timeWeightedReturn1y,
    benchmark1yPct: p.benchmarkReturn1y,
    outperformance1yPts: round2(p.timeWeightedReturn1y - p.benchmarkReturn1y),
    twr6mPct: round2(comparison6m.portfolio * 100),
    benchmark6mPct: round2(comparison6m.benchmark * 100),
    outperformance6mPts: round2(comparison6m.outperformance * 100),
    dividendsYtd: p.dividendsYtd,
  };
}

export type ContributionRoomToolResult = {
  /** Room left, CAD, hand-entered (12,500). */
  roomLeft: number;
  /** Total lifetime room, CAD (95,000). */
  roomTotal: number;
  /** Room already used, CAD (82,500). */
  roomUsed: number;
  /** Percent of total room used (86.84). */
  roomUsedPct: number;
  /** Whether the room figure was hand-entered (always true in the demo). */
  handEntered: boolean;
  /** Over-contribution warning (1% per month). */
  warning: string;
};

/** Contribution room left, plus the 1%/month over-contribution warning. */
export function getContributionRoom(): ContributionRoomToolResult {
  const p = DEMO_PORTFOLIO;
  const roomUsed = round2(p.contributionRoomTotal - p.contributionRoom);
  return {
    roomLeft: p.contributionRoom,
    roomTotal: p.contributionRoomTotal,
    roomUsed,
    roomUsedPct: round2((roomUsed / p.contributionRoomTotal) * 100),
    handEntered: true,
    warning:
      "Over-contributing to a TFSA costs 1% per month on the excess " +
      "amount, so check your room before adding money.",
  };
}

// Tool definitions sent to the Anthropic API in live mode.
const TOOL_DEFINITIONS = [
  {
    name: "getHoldings",
    description:
      "Read-only: list the portfolio holdings with symbol, name, value in CAD and weight in percent, plus the total value and the largest holding.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "getPerformance",
    description:
      "Read-only: 1-year and 6-month time-weighted returns versus XEQT, outperformance in percentage points, and dividends year-to-date.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "getContributionRoom",
    description:
      "Read-only: TFSA contribution room left and total (hand-entered), room used, and the 1%-per-month over-contribution warning.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
] as const;

/** Execute a tool call locally by name. Throws on an unknown tool. */
export function runTool(name: string): unknown {
  switch (name) {
    case "getHoldings":
      return getHoldings();
    case "getPerformance":
      return getPerformance();
    case "getContributionRoom":
      return getContributionRoom();
    default:
      throw new Error(`runTool: unknown tool "${name}".`);
  }
}

// ---------------------------------------------------------------------------
// Guardrails — checked before any LLM call, in both modes
// ---------------------------------------------------------------------------

/**
 * Patterns that mark a question as a trading instruction or a request
 * for personalized advice. Any buy/sell/hold wording is refused — the
 * app is informational only (PRD feature 4, out of scope: trading,
 * advice or recommendations).
 */
const REFUSAL_PATTERNS: RegExp[] = [
  /\bbuy\b/i,
  /\bsell\b/i,
  /\bshort\b/i,
  /\bhold\b/i,
  /\bshould i\b/i,
  /\bwhat should i invest/i,
  /\bwhat (to|should i) (buy|invest)\b/i,
  /\binvest in\b/i,
  /\brecommend/i,
  /\bbest (stock|etf|fund|investment)/i,
  /\bworth (buying|investing)\b/i,
  /\bswitch (to|into)\b/i,
];

/** True when the question asks for trading or personalized advice. */
export function isAdviceRequest(question: string): boolean {
  return REFUSAL_PATTERNS.some((re) => re.test(question));
}

const REFUSAL_TEXT =
  "I can't help with that — TFSA Pulse is informational only. I can " +
  "tell you how your TFSA has performed, what you hold, and how much " +
  "contribution room you have, but I can't give buy, sell, or hold " +
  "recommendations or personalized investment advice. " +
  "A licensed planner can help with decisions about what to buy or sell.";

/** The refusal answer, with the disclaimer line. */
export function refusalAnswer(): string {
  return withDisclaimer(REFUSAL_TEXT);
}

// ---------------------------------------------------------------------------
// Demo-mode deterministic answers (no LLM)
// ---------------------------------------------------------------------------

function performanceAnswer(): string {
  const perf = getPerformance();
  return withDisclaimer(
    `Over the past year your TFSA returned ${perf.twr1yPct}% on a ` +
      `time-weighted basis, versus ${perf.benchmark1yPct}% for XEQT — ` +
      `you beat it by ${perf.outperformance1yPts} percentage points. ` +
      `Over the last six months it was ${perf.twr6mPct}% versus ` +
      `${perf.benchmark6mPct}% for XEQT, a lead of ` +
      `${perf.outperformance6mPts} points. ` +
      `Dividends so far this year total ${fmtCad(perf.dividendsYtd)}.`,
  );
}

function roomAnswer(): string {
  const room = getContributionRoom();
  return withDisclaimer(
    `You have ${fmtCad(room.roomLeft)} of contribution room left, out of ` +
      `${fmtCad(room.roomTotal)} total room — about ${room.roomUsedPct}% ` +
      `used. This figure is entered by hand, since the CRA has no API. ` +
      `${room.warning}`,
  );
}

function holdingsAnswer(): string {
  const h = getHoldings();
  const lines = h.holdings
    .map((x) => `${x.symbol} (${x.name}): ${fmtCad(x.value)}, ${x.weight}%`)
    .join("; ");
  return withDisclaimer(
    `You hold ${h.holdings.length} positions worth ${fmtCad(h.totalValue)} ` +
      `in total: ${lines}. Your largest holding is ${h.largest.symbol} ` +
      `at ${h.largest.weight}% of the portfolio (${fmtCad(h.largest.value)}).`,
  );
}

function dividendsAnswer(): string {
  const perf = getPerformance();
  return withDisclaimer(
    `You received ${fmtCad(perf.dividendsYtd)} in dividends so far this year.`,
  );
}

function generalAnswer(): string {
  const h = getHoldings();
  const perf = getPerformance();
  const room = getContributionRoom();
  return withDisclaimer(
    `Your TFSA is worth ${fmtCad(h.totalValue)} across ` +
      `${h.holdings.length} holdings, with ${h.largest.symbol} the largest ` +
      `at ${h.largest.weight}%. Over the past year it returned ` +
      `${perf.twr1yPct}% versus ${perf.benchmark1yPct}% for XEQT, and ` +
      `you have ${fmtCad(room.roomLeft)} of contribution room left. ` +
      `Ask me how you're doing versus XEQT, what you hold, or how much ` +
      `room you have, and I'll pull the exact numbers.`,
  );
}

/** Route a demo-mode question to the relevant tool(s) by keyword. */
export function answerInDemoMode(question: string): string {
  const q = question.toLowerCase();
  if (/\bdividend/.test(q)) return dividendsAnswer();
  if (
    /\bxeqt\b/.test(q) ||
    /\breturn/.test(q) ||
    /\bperformance\b/.test(q) ||
    /\bdoing\b/.test(q) ||
    /\bdid i do\b/.test(q) ||
    /\bbeat\b/.test(q) ||
    /\boutperform/.test(q) ||
    /\b6[-\s]?months?\b/.test(q) ||
    /\b1[-\s]?years?\b/.test(q)
  ) {
    return performanceAnswer();
  }
  if (
    /\broom\b/.test(q) ||
    /\bcontribut/.test(q) ||
    /\bover-contribut/.test(q)
  ) {
    return roomAnswer();
  }
  if (
    /\bholdings?\b/.test(q) ||
    /\blargest\b/.test(q) ||
    /\bwhat do i (own|have)\b/.test(q) ||
    /\bpositions?\b/.test(q)
  ) {
    return holdingsAnswer();
  }
  return generalAnswer();
}

// ---------------------------------------------------------------------------
// Live-mode tool-use loop (code only — no key exists here, so it never runs)
// ---------------------------------------------------------------------------

type ClaudeMessage = {
  role: "user" | "assistant";
  // Content is a string for plain turns and an array of content blocks
  // (text / tool_use / tool_result) during the tool-use loop.
  content: unknown;
};

type ClaudeToolUseResponse = {
  content?: Array<{
    type?: string;
    text?: string;
    name?: string;
    id?: string;
    input?: Record<string, unknown>;
  }>;
  stop_reason?: string;
};

/**
 * Live tool-use loop: send the question with the three tools, execute
 * any returned tool calls locally, send the results back, and repeat
 * (max 5 rounds) until the model answers in text. Any API error is
 * caught and returned as a graceful failure message, never thrown.
 */
export async function askLive(question: string): Promise<string> {
  try {
    const messages: ClaudeMessage[] = [
      { role: "user", content: question },
    ];
    for (let round = 0; round < 5; round++) {
      const data = (await callClaude(
        messages as Array<{ role: "user" | "assistant"; content: string }>,
        [...TOOL_DEFINITIONS],
      )) as unknown as ClaudeToolUseResponse;
      const blocks = data.content ?? [];
      const toolUses = blocks.filter((b) => b.type === "tool_use");
      const textBlock = blocks.find((b) => b.type === "text" && b.text);
      if (toolUses.length === 0) {
        const text = textBlock?.text?.trim() || "";
        return withDisclaimer(
          text ||
            "I couldn't put together an answer from your portfolio numbers just now. Please try rephrasing your question.",
        );
      }
      // Hand the model's reply (with its tool calls) back, then the results.
      messages.push({ role: "assistant", content: blocks });
      const results = toolUses.map((call) => {
        let result: unknown;
        try {
          result = runTool(call.name ?? "");
        } catch (err) {
          result = {
            error: err instanceof Error ? err.message : "Tool failed.",
          };
        }
        return {
          type: "tool_result",
          tool_use_id: call.id,
          content: JSON.stringify(result),
        };
      });
      messages.push({ role: "user", content: results });
    }
    return withDisclaimer(
      "I ran out of steps while checking your portfolio numbers. Please try asking a simpler question.",
    );
  } catch {
    return withDisclaimer(
      "I couldn't reach the AI service just now, so I can't answer that yet. Your portfolio numbers on the dashboard are unchanged — please try again later.",
    );
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Answer a question about the portfolio. Guardrails first, then demo
 * deterministic answers, then the live tool-use loop. Never throws for
 * a bad question — an empty question gets a prompt to ask something.
 */
export async function askPortfolio(question: string): Promise<string> {
  const trimmed = question.trim();
  if (!trimmed) {
    return withDisclaimer(
      "Ask me something about your TFSA — for example, how you're doing versus XEQT, what your largest holding is, or how much contribution room you have left.",
    );
  }
  if (isAdviceRequest(trimmed)) {
    return refusalAnswer();
  }
  if (!isLiveMode()) {
    return answerInDemoMode(trimmed);
  }
  return askLive(trimmed);
}

// Re-exported for callers that need the shared system prompt.
export { AI_SYSTEM_PROMPT };
