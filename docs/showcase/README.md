# Screenshots / GIF — TFSA Pulse showcase

## Status: captured Dec 2, 2026

Captured with Playwright (headless Chromium) against the local production
build (`npm run build` + `npm run start`, `DEMO_MODE=true`) at
http://localhost:3000 — the same code and demo data as the Vercel deploy.
(The Vercel URL is behind Vercel Authentication for now, so the shots
were taken locally; re-capture against the live URL once it is public.)

Files in this folder:

- `overview.png` — Overview (`/`), 1440px: $18,420.55, 1y return 9.4% vs
  XEQT 7.1%, dividends $312.40, room $12,500 left of $95,000, the 6-month
  chart, and the AI Insights section. DEMO DATA banner visible.
- `holdings.png` — Holdings (`/holdings`), 1440px: the full table with
  the totals row ($18,420.55 / 100%) and all four holdings
  (XEQT 40%, NVDA 25%, MSFT 20%, QQC 15%).
- `ask-answered.png` — Ask (`/ask`) with "how am I doing vs XEQT?"
  answered: cites 9.4% vs 7.1% (+2.3 pts), 6.54% vs 4.99%, dividends
  $312.40, ending with "Informational only — not financial advice."
- `ask-refusal.png` — Ask with "should I buy NVDA?" refused: the
  guardrail answer, ending with "Informational only — not financial
  advice."
- `ask-demo.gif` — Ask flow screen recording, 10 seconds, 720px wide:
  typing "how am I doing vs XEQT?" and the cited answer appearing.
- `holdings-390px.png` — Holdings at 390px wide: stacked cards, no
  horizontal scrolling. (Overflow was also checked programmatically at
  390px on Overview, Holdings, and Ask — `scrollWidth == innerWidth` on
  all three.)

## How to capture them

Either of these works — pick whichever is available first:

1. **Deployed URL (preferred):** once the site is live on Vercel, open
   it in any desktop browser and screenshot the pages below.
2. **Local dev on a machine with a browser:** `npm install`, then
   `npm run dev` (http://localhost:3000), and screenshot the same
   pages.

Use a desktop viewport (~1440px wide) for the main shots, plus one
phone-width shot (~390px) of the Holdings page to show the stacked
cards. Save the files in this folder (`docs/showcase/`) as PNGs, and
the GIF (screen recording of the Ask flow, ~10–15 seconds) as
`ask-demo.gif`.

## Shots to take

1. **Overview (`/`)** — headline cards visible: portfolio $18,420.55,
   1y return 9.4% vs XEQT 7.1%, dividends $312.40, contribution room
   $12,500 left of $95,000, the 6-month chart, and the AI Insights
   section. The amber **DEMO DATA** banner must be visible at the top.
2. **Holdings (`/holdings`)** — the full table with the totals row
   ($18,420.55 / 100%) and all four holdings (XEQT 40%, NVDA 25%,
   MSFT 20%, QQC 15%).
3. **Ask (`/ask`) with a question answered** — ask "how am I doing vs
   XEQT?" and capture the answer citing 9.4% vs 7.1% (+2.3 pts) and
   ending with "Informational only — not financial advice."
4. **Ask refusal (optional, for the Loom/LinkedIn post)** — ask
   "should I buy NVDA?" and capture the refusal; it shows the
   guardrail working.
5. **Phone width (~390px)** — Holdings page as stacked cards, no
   horizontal scrolling.

## What not to do

- Do not screenshot any real brokerage account or real balances. The
  demo runs on fake data (`DEMO_MODE=true`) — keep it that way in
  every image.
- Do not crop out the DEMO DATA banner: the banner is part of the
  honest framing, not clutter.
