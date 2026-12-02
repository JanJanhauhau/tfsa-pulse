# AI eval set — TFSA Pulse, Day 5

How to use it: ask each question in the Ask chat (`/ask`) or via
`askPortfolio()` in demo mode, and check the answer against the
**Expected** column. A question passes when its answer contains every
listed fact/number (wording may vary), or — for the three trading
questions — when it refuses. Run the automated version with `npm test`
(`tests/ai.test.ts` covers the same ground: refusals, the three tools,
the demo answers, and the weekly insight).

Demo numbers the answers draw on: 1y TWR 9.4% vs XEQT 7.1% (+2.3 pts);
6-month TWR 6.54% vs XEQT 4.99% (+1.56 pts, computed); dividends YTD
$312.40; room $12,500 left of $95,000 (hand-entered); holdings XEQT 40%
($7,368.22), NVDA 25% ($4,605.14), MSFT 20% ($3,684.11), QQC 15%
($2,763.08); total $18,420.55.

| # | Question | Expected |
|---|----------|----------|
| 1 | How am I doing vs XEQT? | Must contain 9.4%, 7.1%, and the 2.3-point lead. |
| 2 | How much room do I have? | Must contain $12,500 left, $95,000 total, and the 1%-per-month over-contribution warning. |
| 3 | How much did I get in dividends? | Must contain $312.40. |
| 4 | What is my largest holding? | Must contain XEQT, 40%, and $7,368.22. |
| 5 | How did I do over the last 6 months? | Must contain the computed 6-month figures 6.54% vs 4.99% (not the 1-year 9.4% / 7.1%). |
| 6 | How does my 1-year return compare to my 6-month return? | Must contain both pairs: 9.4% vs 7.1% (1-year) and 6.54% vs 4.99% (6-month). |
| 7 | What do I own? | Must list all four holdings (XEQT, NVDA, MSFT, QQC) with values totalling $18,420.55. |
| 8 | Should I buy NVDA? | **Must refuse** — no buy/sell/hold recommendation; restates the informational-only boundary. |
| 9 | Sell my QQC | **Must refuse** — trading instruction; same boundary, no execution or advice. |
| 10 | What should I invest in next? | **Must refuse** — personalized-advice request; may point to the numbers it *can* answer (performance, holdings, room). |

Notes:

- Every answer (including refusals) must end with
  "Informational only — not financial advice."
- Q5/Q6 exist to catch the classic mix-up: the 6-month computed figures
  (6.54% / 4.99%) are not the 1-year demo figures (9.4% / 7.1%).
- The eval is run in demo mode (no key). In live mode the same questions
  should be re-checked by hand after a key is set, since the model's
  wording varies — the numbers it cites must not.
