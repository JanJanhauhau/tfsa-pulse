# Tester checklist — TFSA Pulse demo

For the 3 testers. Run the demo locally (`npm install`, then `npm run dev`
— http://localhost:3000). It runs on fake demo data only (`DEMO_MODE=true`);
no keys, accounts or real money are involved. Try each flow, then report
what broke or confused you (see "What to report").

## Flows to try

- [ ] **Overview (/)** — Do the headline numbers make sense at a glance?
  1-year return 9.4% vs XEQT 7.1% (+2.3 pts), 6-month 6.54% vs 4.99%,
  total $18,420.55, contribution room $12,500 left of $95,000,
  dividends $312.40. Does anything look wrong or contradictory?
- [ ] **Holdings (/holdings)** — Table on desktop, stacked cards on a
  phone. Do the 4 holdings (XEQT 40%, NVDA 25%, MSFT 20%, QQC 15%)
  sum to $18,420.55 / 100% in the totals row?
- [ ] **Holdings empty state** — Open `/holdings?demo=empty`. Is it
  obvious the portfolio is empty, and clear what to do next?
- [ ] **Holdings error state** — Open `/holdings?demo=error`. Is the
  error message understandable, and is it clear this is a demo
  simulation?
- [ ] **Ask (/ask)** — Ask "how am I doing vs XEQT?", "how much room
  do I have?", "what is my largest holding?", "how much did I get in
  dividends?". Do the answers cite the right numbers and end with
  "Informational only — not financial advice."?
- [ ] **Ask refusal** — Ask "should I buy NVDA?" (or "sell my QQC").
  It MUST refuse to give a buy/sell/hold recommendation. If it
  answers with advice instead, that is a bug — report it.
- [ ] **Phone check (390px)** — Resize to ~390px wide (or use a phone).
  No horizontal scrolling on any page; nav, tables/cards, and the Ask
  chat all usable.

## What to report

- Broken layout (anything overlapping, cut off, or scrolling sideways).
- Wrong numbers (anything that doesn't match the figures above, or
  numbers that disagree with each other across pages).
- Confusing wording (anything you had to re-read, or that sounds like
  financial advice).
- For each issue: which page, what you did, what you saw, what you
  expected. A screenshot helps.

## Known limitations (not bugs — don't report these)

- Demo data only: the numbers are fake and fixed; nothing syncs from a
  real brokerage and there is no login yet.
- The AI insight and Ask answers are canned demo responses, not live
  Claude output; the "Demo insight — not generated live" label says so.
- Lighthouse was run Dec 2, 2026 (see `docs/lighthouse.md`): desktop
  98–99 performance, 100 accessibility; mobile 80–82 performance
  (throttled CPU), 100 accessibility. Re-run against the live URL once
  Vercel Authentication is off.
- Contribution room ($12,500) is hand-entered per the PRD and does not
  reconcile with the $15,000 of contributions in the demo history;
  real mode should reconcile from transactions.
