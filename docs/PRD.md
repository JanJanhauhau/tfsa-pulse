# TFSA Pulse — Product Requirements Document (PRD)

**Status:** Day 1 draft · **Date:** Dec 2, 2026
**Built during an internship at Wytech Consulting Inc., against a client-style brief (fictional client).**

## 1. Problem

Harbourline Wealth Partners is a fictional small Vancouver advice-only
financial planning firm (6 planners, ~400 households). Most clients are aged
25–45 and hold self-directed TFSAs at online brokers such as Wealthsimple
and Questrade.

- Clients send screenshots or PDF statements before every review meeting;
  planners spend about **45 minutes per client rebuilding performance in
  Excel**.
- Clients cannot tell if their TFSA is beating a simple all-in-one ETF, so
  reviews start with confusion.
- **Over-contribution penalties (1% per month)** happen because clients lose
  track of their contribution room.
- The firm wants to test an AI-assisted service before investing in a full
  platform.

## 2. Target user

A 25–45-year-old self-directed TFSA holder who wants a plain-language answer
to one question: *"Is my TFSA actually doing well, and how much room do I
have left?"* Secondary user: their planner, who reviews the AI summary
before the meeting.

## 3. One-line pitch

"See how your TFSA is really doing, vs. the market and your contribution
room, with an AI analyst that tells you why."

## 4. MVP features (5)

1. **Read-only sync** of your Wealthsimple TFSA through SnapTrade
   (holdings, transactions, dividends). Read-only only — no trading.
2. **Performance:** time-weighted return compared with benchmarks (XEQT,
   S&P/TSX 60, S&P 500 in CAD), so deposits never look like gains.
3. **Contribution-room tracker** (room entered by hand; CRA has no API).
4. **AI weekly insight** and an "Ask my portfolio" chat, powered by the
   Claude API. Informational only — no buy/sell advice; answers cite the
   numbers used.
5. **Demo mode** with realistic fake data, so the public site never shows
   your real money.

## 5. Out of scope

- Trading, advice or recommendations
- Multi-user planner admin
- Mobile app stores
- Daily automatic sync (run the sync script by hand in the MVP)
- Login for real-data mode in the public demo (real data stays on your
  laptop only)

## 6. Success criteria (prototype)

- A planner can open the dashboard and understand a client's TFSA vs.
  benchmark in under 10 minutes (vs. ~45 minutes rebuilding in Excel).
- Contribution room is visible at a glance, with an over-contribution
  warning before the 1%/month penalty can bite.
- The AI summary is plain language a planner can review before a meeting.
- Proof that no client credentials are stored and the data stays private:
  read-only SnapTrade connection, no secrets in the repo, demo data in
  public.

## 7. Tech stack

Next.js + TypeScript + Tailwind, Supabase (Postgres), SnapTrade,
Claude API, Vercel. See `README.md` and `CLAUDE.md`.
