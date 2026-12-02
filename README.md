# TFSA Pulse

**See how your TFSA is really doing, vs. the market and your contribution room, with an AI analyst that tells you why.**

Built during an internship at Wytech Consulting Inc., against a client-style
brief (fictional client: Harbourline Wealth Partners — see `docs/PRD.md`).
Recruiters value a realistic brief; invented client claims are not made.

## The problem

Harbourline's planners spend about 45 minutes per client rebuilding TFSA
performance in Excel before every review. Clients can't tell if they're
beating a simple all-in-one ETF, and over-contribution penalties (1% per
month) happen because nobody tracks contribution room. TFSA Pulse is a
working prototype that answers those three things in under 10 minutes.

## What it does (MVP)

1. Read-only sync of your Wealthsimple TFSA through SnapTrade (holdings,
   transactions, dividends) — read-only, no trading.
2. Time-weighted return vs. benchmarks: XEQT, S&P/TSX 60, S&P 500 (CAD).
3. Contribution-room tracker (room entered by hand; CRA has no API).
4. AI weekly insight + "Ask my portfolio" chat via the Claude API —
   informational only, no buy/sell advice, answers cite the numbers used.
5. Demo mode with realistic fake data, so the public site never shows your
   real money.

## Tech stack

Next.js (App Router) + TypeScript + Tailwind · Supabase (Postgres) ·
SnapTrade · Claude API · Vercel

## Architecture

```
SnapTrade / market APIs
        │  (nightly sync job, run by hand in the MVP)
        ▼
   Postgres (Supabase) — holdings snapshots, transactions, benchmarks, FX
        │
        ▼
   Dashboard + AI layer (read-only from Postgres)
```

Data flows one way. The dashboard and AI layer never talk to a brokerage
directly.

### Data model (Day 2)

Schema: `supabase/migrations/0001_init.sql`. `benchmarks` and `fx_rates`
are global reference data, so they don't link to an account.

```mermaid
erDiagram
    accounts ||--o{ holdings_snapshots : "has"
    accounts ||--o{ transactions : "has"
    accounts {
        uuid id PK
        text snaptrade_account_id "UK, nullable"
        text provider
        text nickname
        char currency
        numeric contribution_room_total
        boolean is_demo
    }
    holdings_snapshots {
        uuid id PK
        uuid account_id FK
        date snapshot_date
        text symbol
        numeric shares
        numeric value
        numeric value_cad
        numeric weight
        numeric change_1y
    }
    transactions {
        uuid id PK
        uuid account_id FK
        text snaptrade_transaction_id "UK, nullable"
        timestamptz occurred_at
        text type
        text symbol
        numeric shares
        numeric amount
        numeric amount_cad
    }
    benchmarks {
        uuid id PK
        text symbol
        date price_date
        numeric close
    }
    fx_rates {
        uuid id PK
        char base_currency
        char quote_currency
        date rate_date
        numeric rate
    }
```

## How to run locally

```sh
cp .env.example .env.local   # fill in your own keys — never commit this file
npm install
npm run dev                  # http://localhost:3000
```

With `DEMO_MODE=true` (the default) the app runs entirely on fake data —
no keys or brokerage account needed. Real mode runs locally only, or behind
Supabase login.

## Decisions and trade-offs

- **SnapTrade over unofficial Wealthsimple libraries** (e.g. `ws-api`):
  the unofficial libraries work but can break without notice; SnapTrade is
  the supported read-only path for a public project.
- **Time-weighted return over simple return:** deposits must not look like
  gains, so performance is time-weighted and unit-tested against
  hand-checked numbers.
- **Demo data in public:** the public demo never shows real balances;
  real-data mode stays local.

*(To be expanded as the build progresses — see `docs/PRD.md`.)*

## Security and privacy

- No login ID, password or API key ever goes into GitHub. Your Wealthsimple
  password never touches the code — you sign in once on SnapTrade's own
  connection screen.
- `.env*` is gitignored before the first commit; only `.env.example` (empty
  values) is committed. Production keys live in Vercel Environment
  Variables only.
- GitHub Secret Scanning + Push Protection on; gitleaks pre-commit hook.
- Never send account numbers or personal identifiers to the Claude API —
  holdings and numbers only.
- If a key leaks: rotate it immediately in that provider's dashboard.
  Deleting the commit is not enough.

## Day 2 — data layer (done)

- **Schema** — `supabase/migrations/0001_init.sql`: five tables
  (`accounts`, `holdings_snapshots`, `transactions`, `benchmarks`,
  `fx_rates`) with primary/foreign keys, unique constraints and indexes.
  Row types in `lib/schema.ts` mirror it, so the seed and sync scripts
  fail to compile if they drift from the migration. The migration is a
  file only — it has not been applied anywhere yet.
- **Seed** — `npm run seed` prints INSERT statements for the fake demo
  portfolio (from `lib/demo-data.ts`) and checks the invariants first:
  holdings sum to $18,420.55, weights sum to 100, contributions sum to
  $15,000, dividends sum to $312.40, benchmark closes compound exactly
  from the monthly XEQT returns. `npm run seed -- --write seed-demo.sql`
  writes them to a file instead. Demo data only, and it refuses to run
  when `DEMO_MODE=false`.
- **SnapTrade sync (skeleton)** — `lib/snaptrade.ts` +
  `scripts/sync-snaptrade.ts`: config from env vars, client setup, fetch
  holdings/transactions, map to schema rows, upsert. The request
  signature (SnapTrade auth) is deliberately not implemented yet, so no
  network call can leave the laptop; `npm run sync` validates the config,
  prints the plan, and stops at the auth wall. Real sync needs the
  Supabase client plugged into the `SyncDb` interface.
- **Env loading for scripts** — `lib/env.ts`: loads `.env.local` for
  plain `node scripts/*.ts` (Next.js only loads it inside `next dev` /
  `next build`). Values are never logged, only variable names.

## Day 3 — performance engine (done)

- **Performance** — `lib/performance.ts`: pure, tested functions the
  dashboard and AI layer build on. Returns are decimals (0.0654 = 6.54%);
  weights are percents, 0–100.
  - `timeWeightedReturn(periodReturns)` — chains sub-period returns.
    The demo's 6 months compound to ~6.54%, not the 9.4% 1-year figure —
    the 9.4% covers a full year.
  - `twrFromValuations(points)` — true TWR from valuation points with
    external cash flows; each sub-period is
    `(endValue - flow) / startValue`, so contributions never look like
    gains.
  - `benchmarkReturn(closes)` — `(last / first) - 1` from a price series.
    The demo XEQT closes compound to ~4.99%, matching the monthly XEQT
    returns.
  - `benchmarkComparison(portfolio, benchmark)` — returns
    `{ portfolio, benchmark, outperformance }` in decimals; 9.4% vs 7.1%
    is +2.3 percentage points.
  - `convertToCad(amount, currency, usdToCadRate)` — CAD passes through,
    USD multiplies by the rate (demo 1.426), rounded to cents; throws on
    any other currency.
  - `sumDividends(transactions)` — sums `amount_cad` of DIVIDEND rows;
    demo dividends total $312.40.
  - `contributionRoom(roomTotal, transactions)` — `roomTotal` minus net
    contributions (contributions − withdrawals). Note: the demo's
    hand-entered room ($12,500 left of $95,000) does not reconcile with
    its transaction history ($15,000 contributed would leave $80,000) —
    per the PRD room is entered by hand, so the demo values are left
    as-is and the discrepancy is documented in the code; real mode
    should reconcile from transactions.
  - `computeWeights(holdings)` — fills each holding's `weight` from
    `value_cad / totalValueCad * 100`; this is what the SnapTrade mapper
    deferred to Day 3. Demo holdings come out 40 / 25 / 20 / 15.
- **Tests** — `tests/performance.test.ts`, Node's built-in `node:test` +
  `node:assert`, no new dependencies. Every formula is checked against
  hand-checked numbers (the arithmetic is written out above each test),
  plus tests for the Day 2 SnapTrade mappers (`toHoldingSnapshotRow` /
  `toTransactionRow`: CAD pass-through, USD × 1.426, type mapping).
  Run with `npm test`.

Still needs the user: create the `tfsa-pulse` repo on GitHub; create the
Supabase project and apply the migration; link Wealthsimple on SnapTrade's
own connection screen and fill in `.env.local`; Figma sketches and Vercel
deploy are still open from Day 1.

## How I used Claude Code

*(Placeholder — filled in as the build progresses: what was delegated to
Claude Code, what was reviewed and fixed, and what the model got wrong.)*
