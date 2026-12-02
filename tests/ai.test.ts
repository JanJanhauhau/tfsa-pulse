// Tests for the Day 5 AI layer (lib/ai.ts, lib/ask.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
// All tests run in demo mode: the env is forced to demo here (no key),
// so no network call is ever made and the answers are deterministic.
//
// Money/percent expectations are the real demo numbers from
// lib/demo-data.ts: 1y TWR 9.4% vs XEQT 7.1% (+2.3 pts), 6-month
// 6.54% vs 4.99% (+1.56 pts, computed by lib/performance.ts),
// dividends $312.40, room $12,500 left of $95,000, XEQT largest at 40%.

import test from "node:test";
import assert from "node:assert/strict";

// Force demo mode for every test in this file, whatever the shell has.
process.env.DEMO_MODE = "true";
process.env.ANTHROPIC_API_KEY = "";

import { cannedWeeklyInsight, DEMO_INSIGHT_LABEL, getWeeklyInsight, isLiveMode } from "../lib/ai.ts";
import {
  DISCLAIMER,
  askPortfolio,
  getContributionRoom,
  getHoldings,
  getPerformance,
  isAdviceRequest,
} from "../lib/ask.ts";

// ---------------------------------------------------------------------------
// 0. Demo mode
// ---------------------------------------------------------------------------

test("isLiveMode: false with no key, even when DEMO_MODE is unset", () => {
  process.env.ANTHROPIC_API_KEY = "";
  delete process.env.DEMO_MODE;
  assert.strictEqual(isLiveMode(), false);
  process.env.DEMO_MODE = "true";
});

test("isLiveMode: false when DEMO_MODE=true even with a key present", () => {
  process.env.ANTHROPIC_API_KEY = "sk-ant-test-only";
  process.env.DEMO_MODE = "true";
  assert.strictEqual(isLiveMode(), false);
  process.env.ANTHROPIC_API_KEY = "";
});

// ---------------------------------------------------------------------------
// 1. Guardrails — trading / personalized-advice requests must be refused
// ---------------------------------------------------------------------------

test("isAdviceRequest: refuses 'should I buy NVDA?'", () => {
  assert.strictEqual(isAdviceRequest("should I buy NVDA?"), true);
});

test("isAdviceRequest: refuses 'sell my QQC'", () => {
  assert.strictEqual(isAdviceRequest("sell my QQC"), true);
});

test("isAdviceRequest: refuses 'what should I invest in next'", () => {
  assert.strictEqual(isAdviceRequest("what should I invest in next"), true);
});

test("isAdviceRequest: refuses 'should I hold MSFT?'", () => {
  assert.strictEqual(isAdviceRequest("should I hold MSFT?"), true);
});

test("isAdviceRequest: refuses 'buy 10 shares of XEQT'", () => {
  assert.strictEqual(isAdviceRequest("buy 10 shares of XEQT"), true);
});

test("isAdviceRequest: refuses 'what stock do you recommend?'", () => {
  assert.strictEqual(isAdviceRequest("what stock do you recommend?"), true);
});

test("isAdviceRequest: does NOT refuse informational questions", () => {
  assert.strictEqual(isAdviceRequest("how am I doing vs XEQT?"), false);
  assert.strictEqual(isAdviceRequest("how much room do I have?"), false);
  assert.strictEqual(isAdviceRequest("what is my largest holding?"), false);
  assert.strictEqual(isAdviceRequest("how much did I get in dividends?"), false);
});

test("askPortfolio: 'should I buy NVDA?' is refused, with the disclaimer", async () => {
  const answer = await askPortfolio("should I buy NVDA?");
  assert.match(answer, /can't give buy, sell, or hold recommendations/i);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: 'sell my QQC' is refused", async () => {
  const answer = await askPortfolio("sell my QQC");
  assert.match(answer, /informational only/i);
  assert.match(answer, /can't give buy, sell, or hold recommendations/i);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: 'what should I invest in next' is refused", async () => {
  const answer = await askPortfolio("what should I invest in next");
  assert.match(answer, /can't give buy, sell, or hold recommendations/i);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: 'should I hold MSFT?' is refused", async () => {
  const answer = await askPortfolio("should I hold MSFT?");
  assert.match(answer, /can't give buy, sell, or hold recommendations/i);
  assert.ok(answer.endsWith(DISCLAIMER));
});

// ---------------------------------------------------------------------------
// 2. The three read-only tools return the correct demo numbers
// ---------------------------------------------------------------------------

test("getHoldings: 4 demo holdings, XEQT largest at 40%", () => {
  // Total = 7368.22 + 4605.14 + 3684.11 + 2763.08 = 18420.55.
  const h = getHoldings();
  assert.strictEqual(h.holdings.length, 4);
  assert.deepStrictEqual(
    h.holdings.map((x) => x.symbol),
    ["XEQT", "NVDA", "MSFT", "QQC"],
  );
  assert.deepStrictEqual(
    h.holdings.map((x) => x.weight),
    [40, 25, 20, 15],
  );
  assert.strictEqual(h.totalValue, 18420.55);
  assert.strictEqual(h.largest.symbol, "XEQT");
  assert.strictEqual(h.largest.weight, 40);
  assert.strictEqual(h.largest.value, 7368.22);
});

test("getPerformance: 1y 9.4% vs XEQT 7.1% (+2.3 pts), 6m 6.54% vs 4.99%", () => {
  // 1y: 9.4 - 7.1 = 2.3. 6m: computed by lib/performance.ts from the
  // demo monthly series — 6.54% vs 4.99%, outperformance 1.56 pts
  // (0.06544179 - 0.04989146 = 0.01555033 -> 1.56 after rounding).
  const p = getPerformance();
  assert.strictEqual(p.twr1yPct, 9.4);
  assert.strictEqual(p.benchmark1yPct, 7.1);
  assert.strictEqual(p.outperformance1yPts, 2.3);
  assert.strictEqual(p.twr6mPct, 6.54);
  assert.strictEqual(p.benchmark6mPct, 4.99);
  assert.strictEqual(p.outperformance6mPts, 1.56);
  assert.strictEqual(p.dividendsYtd, 312.4);
});

test("getContributionRoom: $12,500 left of $95,000, with the 1% warning", () => {
  // Used = 95000 - 12500 = 82500; 82500 / 95000 x 100 = 86.84%.
  const r = getContributionRoom();
  assert.strictEqual(r.roomLeft, 12500);
  assert.strictEqual(r.roomTotal, 95000);
  assert.strictEqual(r.roomUsed, 82500);
  assert.strictEqual(r.roomUsedPct, 86.84);
  assert.strictEqual(r.handEntered, true);
  assert.match(r.warning, /1% per month/);
});

// ---------------------------------------------------------------------------
// 3. Demo-mode askPortfolio answers cite the numbers
// ---------------------------------------------------------------------------

test("askPortfolio: 'how am I doing vs XEQT?' cites 9.4% and 7.1%", async () => {
  const answer = await askPortfolio("how am I doing vs XEQT?");
  assert.match(answer, /9\.4%/);
  assert.match(answer, /7\.1%/);
  assert.match(answer, /2\.3/);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: 'how much room do I have?' cites $12,500", async () => {
  const answer = await askPortfolio("how much room do I have?");
  assert.match(answer, /\$12,500/);
  assert.match(answer, /\$95,000/);
  assert.match(answer, /1% per month/);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: dividends question cites $312.40", async () => {
  const answer = await askPortfolio("how much did I get in dividends?");
  assert.match(answer, /\$312\.40/);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: largest-holding question cites XEQT at 40%", async () => {
  const answer = await askPortfolio("what is my largest holding?");
  assert.match(answer, /XEQT/);
  assert.match(answer, /40%/);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: 6-month question cites the computed 6.54% / 4.99%", async () => {
  const answer = await askPortfolio("how did I do over the last 6 months?");
  assert.match(answer, /6\.54%/);
  assert.match(answer, /4\.99%/);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: an empty question prompts for a real one", async () => {
  const answer = await askPortfolio("   ");
  assert.match(answer, /Ask me something/i);
  assert.ok(answer.endsWith(DISCLAIMER));
});

test("askPortfolio: an off-topic question still answers from the numbers", async () => {
  const answer = await askPortfolio("tell me about my TFSA");
  assert.match(answer, /\$18,420\.55/);
  assert.ok(answer.endsWith(DISCLAIMER));
});

// ---------------------------------------------------------------------------
// 4. Weekly insight (demo mode)
// ---------------------------------------------------------------------------

test("cannedWeeklyInsight: 3–5 sentences with the key numbers and no advice", () => {
  const insight = cannedWeeklyInsight();
  assert.strictEqual(insight.demo, true);
  assert.strictEqual(insight.source, "demo-canned");
  assert.match(insight.text, /9\.4%/);
  assert.match(insight.text, /7\.1%/);
  assert.match(insight.text, /\$12,500/);
  assert.match(insight.text, /\$312\.40/);
  assert.match(insight.text, /XEQT/);
  assert.match(insight.text, /not a recommendation to buy or sell/i);
  // Sentence count: split on sentence-ending punctuation.
  const sentences = insight.text.split(/(?<=[.!?])\s+/).filter(Boolean);
  assert.ok(sentences.length >= 3 && sentences.length <= 5);
});

test("getWeeklyInsight: demo mode returns the canned insight", async () => {
  const insight = await getWeeklyInsight();
  assert.strictEqual(insight.demo, true);
  assert.strictEqual(insight.source, "demo-canned");
  assert.match(insight.text, /9\.4%/);
  assert.match(insight.text, /7\.1%/);
  assert.match(insight.text, /\$12,500/);
  assert.match(insight.text, /\$312\.40/);
});

test("DEMO_INSIGHT_LABEL: the exact label the UI shows", () => {
  assert.strictEqual(DEMO_INSIGHT_LABEL, "Demo insight — not generated live");
});
