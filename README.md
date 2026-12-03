# TFSA Pulse

**See how your TFSA is really doing, vs. the market and your contribution room, with an AI analyst that tells you why.**

Built during an internship at Wytech Consulting Inc., against a client-style
brief (fictional client: Harbourline Wealth Partners — see `docs/PRD.md`).
Recruiters value a realistic brief; invented client claims are not made.

**Live demo (fake data only):** https://tfsa-pulse-53wou9ubf-jan-hau.vercel.app
— the public site runs `DEMO_MODE=true` and never shows real money.
**Repo:** https://github.com/JanJanhauhau/tfsa-pulse

> Note (Dec 2, 2026): the Vercel URL is currently behind Vercel
> Authentication (SSO) — visitors without a Vercel login get redirected
> to a sign-in page. Turn it off in the Vercel dashboard (project
> Settings → Deployment Protection → disable Vercel Authentication) to
> make the demo truly public, then re-run Lighthouse against the live
> URL (see `docs/lighthouse.md`).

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

![TFSA Pulse architecture](docs/architecture.png)

```mermaid
flowchart TB
    subgraph External["External services (read-only)"]
        ST[SnapTrade API]
        MK[Market data APIs]
        CL[Claude API]
    end
    subgraph Sync["Sync job (run by hand in the MVP)"]
        SY[scripts/sync-snaptrade.ts]
    end
    subgraph DB["Postgres — Supabase"]
        PG[(accounts · holdings_snapshots · transactions · benchmarks · fx_rates)]
    end
    subgraph App["Next.js app (Vercel)"]
        OV[Overview / Holdings]
        AI[AI layer — weekly insight + Ask]
    end
    subgraph Quality["Quality & security gates"]
        CI[GitHub Actions CI — typecheck · build · tests · gitleaks]
        HOOK[gitleaks pre-commit hook]
        AUTH[Supabase Auth scaffolding — disabled in demo mode]
    end
    ST --> SY
    MK --> SY
    SY --> PG
    PG --> OV
    PG --> AI
    CL --> AI
    CI -.-> App
    HOOK -.-> App
    AUTH -.-> App
```

The ER diagram for the five tables is under "Data model (Day 2)" below.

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
no keys or brokerage account needed. That is also the mode the public
Vercel deploy runs in: the public site never shows real money.

### Live dashboard (local only)

After a sync has run (`npm run sync`, see "Live sync" below), the same
app can show the real synced portfolio — on your own laptop only:

```sh
# in .env.local:
#   DEMO_MODE=false
#   NEXT_PUBLIC_SUPABASE_URL=...       (Supabase dashboard → Settings → API)
#   NEXT_PUBLIC_SUPABASE_ANON_KEY=...  (same place; the publishable key)
npm run dev                  # http://localhost:3000
```

Live mode shows the latest synced snapshot (holdings + total value +
weights, dividends year-to-date) and the hand-entered contribution
room ($6,450 left of $14,000 total, verified 2 Dec 2026). The account
is picked by rule, never hardcoded: demo accounts are excluded, and
among the rest the account with holdings on the latest snapshot date
wins — so the demo account and the empty second TFSA never appear.

Not in live mode yet, by design: the return / benchmark comparison
needs a second snapshot (there is only one so far), so the return card
says so instead of inventing a number; and the AI insight needs an
`ANTHROPIC_API_KEY` — without one the page shows a note instead of
the canned demo insight, which cites demo numbers. Live mode only
activates when `DEMO_MODE=false` AND both Supabase vars are present;
anything else renders the demo, which is the safe default.

## Live sync (run locally)

The public demo runs on fake data. The real sync pulls your actual
Wealthsimple TFSA through SnapTrade, read-only, and writes it to your
Supabase project — all from your own laptop; no keys ever leave it.

```sh
cp .env.example .env.local   # if you have not already
npm install
```

1. **Keys in `.env.local`** — never commit this file:
   - `SNAPRADE_CLIENT_ID` and `SNAPRADE_CONSUMER_KEY` — SnapTrade
     dashboard → API Key page → create a Personal API key. (This is a
     Personal key, not a Commercial one — see the note below.)
   - `NEXT_PUBLIC_SUPABASE_URL` — Supabase dashboard → Settings →
     API Keys.
   - `SUPABASE_SERVICE_ROLE_KEY` — same place, the Secret key. The
     sync WRITES with this key: it bypasses RLS, so it must never be
     `NEXT_PUBLIC_` prefixed, never reach the browser, never be
     committed, and never be pasted in chat.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — same place, the publishable
     key. The dashboard only READS with it (see "Live dashboard"
     above); the tables have RLS enabled with a SELECT-only policy
     for anon, so the anon key can never write even though it is
     embedded in the app.
   - `DEMO_MODE=false`.
2. **Link Wealthsimple** — in the SnapTrade Dashboard, connect
   Wealthsimple (read-only). With a Personal API key the key IS the
   user, so a link made in the dashboard already belongs to this key —
   the sync sees it without re-linking. If the account is not
   connected yet, the Connection Portal (POST /snapTrade/login) opens
   for the key owner's own connections.
3. **Sync**:
   ```sh
   npm run sync
   ```
   Optional flags: `--snapshot-date YYYY-MM-DD` (default today) and
   `--usd-cad <rate>` (default 1.426). It upserts the accounts row,
   then the holdings and transactions for that snapshot date.

> Personal vs Commercial: this project uses a Personal API key, so
> there is no register step and no `SNAPRADE_USER_ID` /
> `SNAPRADE_USER_SECRET` — account data is fetched without a user
> pair. The first version used the commercial flow (`registerUser`),
> but with a Personal key that call fails with 400: POST
> /snapTrade/registerUser is commercial-only. Do not re-add it.

> Endpoint versions: SnapTrade retired the old account endpoints for
> customers who sign up after Dec 1, 2026 — they return HTTP 410 Gone.
> This project uses the replacements: GET `/accounts/all` (response is
> `{ results: [...] }`, investment accounts only), GET
> `/accounts/{id}/positions/all` (also `{ results: [...] }`; value is
> units × price, since positions carry no `market_value`), and GET
> `/accounts/{id}/transactions` (response is `{ data: [...] }`).
> The first real sync hit the 410 on GET `/accounts`; the 410 (not a
> 401) also showed the `Signature` header is accepted for the Personal
> key.
>
> Once the sync has written rows, the dashboard can show them locally —
> see "Live dashboard (local only)" above. The public deploy stays in
> demo mode.

## Decisions and trade-offs

- **SnapTrade over unofficial Wealthsimple libraries** (e.g. `ws-api`):
  the unofficial libraries work but can break without notice; SnapTrade is
  the supported read-only path for a public project.
- **Time-weighted return over simple return:** deposits must not look like
  gains, so performance is time-weighted and unit-tested against
  hand-checked numbers.
- **Demo data in public:** the public demo never shows real balances;
  real-data mode stays local.
- **Canned demo AI, live code path behind a key:** in demo mode the
  insight and Ask answers are deterministic and labelled as demo, so the
  prototype is reviewable with no key; the real Claude tool-use loop is
  written but untested live (no key exists yet).
- **No new dependencies for the AI layer:** the Anthropic API is called
  with plain `fetch`, and tests use Node's built-in `node:test` — the
  prototype adds no SDK or test-framework weight.

See `docs/PRD.md` for the original brief and success criteria.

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
  fail to compile if they drift from the migration. Applied 2 Dec
  to the Supabase project tfsa-pulse and verified (accounts 1,
  holdings 4, transactions 5, benchmarks 6, fx_rates 1).
  `holdings_snapshots.shares` is nullable — demo rows carry
  value/weight, not share counts.
- **Seed** — `npm run seed` prints INSERT statements for the fake demo
  portfolio (from `lib/demo-data.ts`) and checks the invariants first:
  holdings sum to $18,420.55, weights sum to 100, contributions sum to
  $15,000, dividends sum to $312.40, benchmark closes compound exactly
  from the monthly XEQT returns. `npm run seed -- --write seed-demo.sql`
  writes them to a file instead. Demo data only, and it refuses to run
  when `DEMO_MODE=false`.
- **SnapTrade sync** — `lib/snaptrade.ts` +
  `scripts/sync-snaptrade.ts`: config from env vars, client setup, fetch
  holdings/transactions, map to schema rows, upsert. Auth is implemented
  from the SnapTrade docs (HMAC-SHA256 request signature, Personal API
  key — no registerUser, no user pair); `npm run sync` runs
  the real sync once DEMO_MODE=false and the env vars are set. Real sync
  still needs the Supabase client plugged into the `SyncDb` interface.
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

## Day 4 — dashboard UI (done)

- **Overview** — `app/page.tsx`: the Day 1 skeleton wired to the Day 3
  engine. The 6-month return vs XEQT is now computed, not hardcoded:
  portfolio TWR via `timeWeightedReturn` on the monthly series
  (+6.54%) and XEQT via `benchmarkReturn` over a price series rebuilt
  from the monthly XEQT returns (+4.99%), outperformance +1.56 pts.
  The 1-year headline (9.4% vs 7.1%) stays a labelled 1-year demo value
  — the demo has no 12-month series, so none was fabricated. Holding
  weights come from `computeWeights` (`lib/holdings.ts` maps the demo
  holdings to snapshot rows first). Contribution room still shows the
  hand-entered $12,500 (per the PRD), not the $80,000 the transaction
  history would reconcile to.
- **Holdings page** — `app/holdings/page.tsx`: table on `sm+` screens,
  stacked cards on phones (no horizontal scrolling); totals row sums to
  $18,420.55 / 100%. Navigation (Overview / Holdings) on both pages
  (`components/nav.tsx`).
- **States, all real code paths** — loading skeleton
  (`app/loading.tsx`, `app/holdings/loading.tsx`,
  `components/loading-skeleton.tsx`); empty state when the holdings
  list is empty (`components/holdings-states.tsx`, reachable in demo
  via `/holdings?demo=empty`); error state when loading throws (same
  component file, reachable in demo via `/holdings?demo=error` —
  demo-only simulation, clearly labelled on the page).
- **Helpers** — `lib/format.ts` (`fmtCad`, `fmtPct`); `lib/holdings.ts`
  (`getDemoHoldings`, `loadDemoHoldings`) is the seam where real-mode
  Postgres loading will plug in later.
- `lib/demo-data.ts` and `lib/performance.ts` untouched.

## Day 5 — AI layer (done)

- **Weekly insight** — `lib/ai.ts`: `getWeeklyInsight()`. In demo mode
  (or with no key) it returns a canned 5-sentence insight built from the
  real demo numbers — 9.4% vs XEQT 7.1%, 6.54% vs 4.99% over 6 months,
  dividends $312.40, largest holding XEQT 40%, $12,500 room left —
  labelled "Demo insight — not generated live". With a key and
  `DEMO_MODE=false` it calls the Anthropic Messages API directly with
  `fetch` (no new SDK dependency; model from `ANTHROPIC_MODEL`, default
  `claude-sonnet-4-5`), with a system prompt that says: informational
  only, no personalized advice, no buy/sell recommendations, cite the
  numbers used, plain language a planner can review. Only holdings and
  numbers are sent — never account numbers or personal identifiers.
  Any API error is caught and returned as a graceful failure message,
  never a crash.
- **"Ask my portfolio"** — `lib/ask.ts`: exactly three read-only tools,
  each a pure function over the demo data — `getHoldings` (symbols,
  names, values, weights), `getPerformance` (1y 9.4% vs 7.1%, +2.3 pts;
  6-month computed 6.54% vs 4.99%), `getContributionRoom` ($12,500 left
  of $95,000, hand-entered, plus the 1%/month over-contribution
  warning). `askPortfolio(question)` checks guardrails first — any
  trading instruction or personalized-advice request (buy/sell/hold,
  "should I…", "what should I invest in", recommendations) is refused
  with a short restatement of the boundary. In demo mode it answers
  deterministically without an LLM: keyword-match to the relevant
  tool(s), run them, compose a plain-language answer citing the
  numbers. With a key it runs the real tool-use loop against the
  Anthropic API (send tools, execute returned calls locally, send
  results back, return the final text) — code only, untested live
  because no key exists. Every answer ends with "Informational only —
  not financial advice."
- **UI** — the Overview's AI Insights placeholder is now the real
  weekly insight (demo label shown in demo mode); new Ask page at
  `/ask` (`app/ask/page.tsx` + client chat `components/ask-chat.tsx`),
  posting to `app/api/ask/route.ts`, which calls `askPortfolio`. "Ask"
  added to the nav. DEMO DATA banner unchanged.
- **Tests** — `tests/ai.test.ts` (node:test, same style as the Day 3
  tests): all four refusal phrasings, the three tools' demo numbers,
  demo answers for vs-XEQT / room / dividends / largest holding /
  6-month questions, and the weekly insight's numbers + demo label.
  `npm test` now runs everything in `tests/`.
- **Eval set** — `docs/ai-eval.md`: 10 questions with expected answers
  (facts/numbers each must contain, or "must refuse" for the 3 trading
  questions). Re-run by hand in live mode once a key exists — the
  model's wording will vary, the numbers it cites must not.
- **Env** — `.env.example` gains the optional `ANTHROPIC_MODEL=` (empty
  value). No key exists anywhere; the code runs in demo mode and fails
  gracefully without one.

## Day 6 — production quality (done)

- **CI** — `.github/workflows/ci.yml`: on push and pull_request,
  ubuntu-latest, Node 22 (LTS at the time; local dev uses Node 24.22.1),
  `npm ci`, `npm run typecheck`, `npm run build`, `npm test`, plus a
  gitleaks scan (official `gitleaks/gitleaks-action@v2`). Minimal —
  no deploy step (Vercel auto-deploys from the repo). The file exists in
  the repo; it was added through the GitHub website because the GitHub
  App cannot write workflow files.
- **Gitleaks** — `.gitleaks.toml` extends the default rule set with
  no custom allowlist entries (nothing sensitive is allowlisted).
  Pre-commit hook at `.githooks/pre-commit` runs
  `gitleaks protect --staged` when gitleaks is installed; when it
  isn't, it prints a warning and lets the commit proceed — it never
  blocks a commit just because the scanner is missing. Enable it
  (once the repo exists) with `git config core.hooksPath .githooks`,
  after installing gitleaks
  (`brew install gitleaks`, or see
  https://github.com/gitleaks/gitleaks#installing). No husky, no new
  npm dependency. GitHub Secret Scanning + Push Protection still need
  turning on in repo settings (a user step).
- **Supabase Auth scaffolding** — `lib/auth.ts`: `getSession()`,
  `signInWithEmail()`, `signOut()`, `requireAuth()` for future
  protected routes, plus an exported `authDisabled` state. Auth is
  gracefully disabled when `DEMO_MODE=true` or either
  `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` is
  missing — functions return a clear "auth not configured" result
  instead of throwing or calling out, and env values are never
  logged. `@supabase/supabase-js` is installed now (done when the
  Supabase project was created); the client is still created through
  a lazy dynamic import, so nothing in `lib/auth.ts` needed to
  change. Sign-in / sign-out return a failed result, never a throw,
  when Supabase is unreachable. Tests in `tests/auth.test.ts` cover
  the disabled behaviour in demo mode, with missing env vars, and
  the unreachable-Supabase path.
- **Lighthouse — run Dec 2, 2026** (see `docs/lighthouse.md`). Against the
  local production build (the Vercel URL is behind Vercel Authentication
  for now — see the note at the top). **Desktop: 98–99 performance, 100
  accessibility, 100 best practices, 100 SEO on all three pages. Mobile:
  80–82 performance, 100 / 100 / 100** — the mobile gap is entirely Total
  Blocking Time from framework JavaScript under Lighthouse's 4× CPU
  throttle; LCP is 0.7–1.0 s and CLS is 0. Fixes made from the findings:
  emerald-600 → emerald-700 text (colour contrast 90–95 → 100),
  always-underlined demo links, the unused Geist_Mono font removed, and
  `experimental.inlineCss: true` (LCP 2.7–2.9 s → 0.7–1.0 s).
  Re-run against the live URL once Vercel Authentication is off.
- **Tester checklist** — `docs/tester-checklist.md`: one page for the
  3 testers (flows to try on the demo, what to report, known
  limitations). Nobody has been recruited yet.

## Day 7 — showcase (done)

- **README polish** — this file, end to end: every figure re-checked
  against the code (portfolio $18,420.55; 1y TWR 9.4% vs XEQT 7.1%,
  +2.3 pts; 6-month TWR 6.54% vs XEQT 4.99%, +1.56 pts; dividends
  $312.40; room $12,500 of $95,000, hand-entered; 128 tests), plus the
  mermaid architecture diagram above and the "Still needs the user"
  list below. No demo-data values or library code changed.
- **Screenshots / GIF — captured Dec 2, 2026** (`docs/showcase/`).
  Playwright against the local production build in demo mode:
  `overview.png`, `holdings.png`, `ask-answered.png` (cites 9.4% vs 7.1%,
  +2.3 pts, ending "Informational only — not financial advice."),
  `ask-refusal.png` (the "should I buy NVDA?" guardrail), `ask-demo.gif`
  (10-second Ask flow), and `holdings-390px.png` (stacked cards, no
  horizontal scrolling — overflow checked programmatically at 390px on
  all three pages). DEMO DATA banner visible in every shot. Re-capture
  against the live URL once it is public.
- **Figma sketches — drafts done Dec 2, 2026** (`docs/figma/`):
  `overview.png`, `holdings.png`, `ask.png` — clean wireframe-style
  sketches matching the built UI, with the real demo numbers. These are
  image drafts for Jan to place in Figma, not Figma files — the three
  pages were never sketched in Figma itself.
- **Loom script** — `docs/loom-script.md`: a ~55-second script
  (~154 words) covering the problem, the demo walkthrough, the AI
  insight + guardrails, and what was learned. No video was recorded.
- **LinkedIn post** — `docs/linkedin-post.md`: a short draft, honestly
  framed (internship at Wytech Consulting Inc., fictional client,
  demo data only). Nothing was posted.
- **Derek sign-off** — `docs/derek-signoff.md`: a one-page checklist
  of what Derek reviews and a sign-off line, for the user to take to
  him. Nobody was contacted.
- **Verification** — `npm run build` and `npm test` re-run after all
  edits; both pass (128 tests: 17 SnapTrade + 46 performance + 26 AI + 13 auth + 12 Supabase DB + 14 live-data).

## How I used Claude Code

What was delegated to Claude Code across Days 1–7:

- **Day 1 — scaffold:** Next.js 16.5 + React 19 + TypeScript strict +
  Tailwind 4 app skeleton, Overview page on demo data, PRD, security
  rules in `CLAUDE.md`.
- **Day 2 — data layer:** the 5-table Postgres schema + migration,
  the seed script with invariant checks, and the SnapTrade sync client
  (request-signature auth implemented from the SnapTrade docs).
- **Day 3 — performance engine:** `lib/performance.ts` (TWR,
  benchmarks, FX, dividends, room, weights) with unit tests against
  hand-checked numbers.
- **Day 4 — dashboard UI:** Overview wired to the engine, Holdings
  page, loading/empty/error states.
- **Day 5 — AI layer:** the weekly insight, the three-tool "Ask my
  portfolio" chat with guardrails, the Ask page, and the 10-question
  eval set.
- **Day 6 — production quality:** CI workflow, gitleaks config +
  pre-commit hook, Supabase Auth scaffolding, tester checklist.
- **Day 7 — showcase:** this README polish, the Loom script, the
  LinkedIn draft, the Derek sign-off checklist, and the screenshots
  note. No library code was changed on Day 7.

What was reviewed and verified: every build and test run was run and
checked (`npm run build`, `npm run typecheck`, `npm test` — 128 tests
passing), dev-server renders were checked page by page, and every
number in the README was grepped back against `lib/demo-data.ts`,
`lib/performance.ts`, `lib/ai.ts`, and `lib/ask.ts` on Day 7.

What the model got wrong, or had to be fixed:

- **Day 4 — 6-month outperformance stated as +1.55 pts**, corrected
  to **+1.56 pts**, the value the engine actually computes
  (6.54% vs 4.99%).
- **Day 3 — the demo's hand-entered room ($12,500 left) does not
  reconcile with its transaction history** ($15,000 contributed would
  leave $80,000 of the $95,000). The numbers were not silently
  changed; the discrepancy is documented in the code and in this
  README, per the PRD (room is hand-entered; CRA has no API), and
  real mode should reconcile from transactions.
- **Day 5 — extensionless imports in `lib/holdings.ts`** broke the
  build under this project's module setup; fixed by using explicit
  `.ts` extensions on relative imports (the form now used across
  `lib/`).

## Still needs the user

Done since Day 7 was written: GitHub repo created
(`JanJanhauhau/tfsa-pulse`); Supabase project created, migration + seed
applied and verified; Wealthsimple linked on SnapTrade and the first live
sync run (Dec 2, 2026); Vercel deploy live (demo mode); security lockdown
done — RLS on with a SELECT-only anon policy, sync writes with the
service-role key (`SUPABASE_SERVICE_ROLE_KEY`, never deployed), verified
end-to-end Dec 2; Lighthouse run; screenshots/GIF captured; Figma
sketches drafted.

Still open — each item needs the user (or Derek):

- [ ] Turn off Vercel Authentication on the deployed project (Vercel
      dashboard → project Settings → Deployment Protection), so the demo
      link is actually public; then re-run Lighthouse against the live
      URL (see `docs/lighthouse.md`) and re-capture the showcase shots
      against it.
- [ ] Turn on GitHub Secret Scanning + Push Protection in repo settings;
      install gitleaks and run `git config core.hooksPath .githooks` on
      the MacBook (the hook file is `.githooks/pre-commit`).
- [ ] Recruit the 3 testers and hand them `docs/tester-checklist.md`
      (outreach note ready in `docs/showcase/ready-to-send.md`).
- [ ] Record the Loom from `docs/loom-script.md` (60 seconds).
- [ ] Post the LinkedIn draft from `docs/showcase/ready-to-send.md`.
- [ ] Derek sign-off — take him `docs/derek-signoff.md`.

Known limitations, stated plainly: live Claude API never tested (no key
exists); the Ask page still serves demo numbers in live mode (do not use
Ask live); the demo's hand-entered room ($12,500 left) does not
reconcile with its $15,000 of demo contributions; mobile Lighthouse
performance is 80–82 under throttling (desktop 98–99) — see
`docs/lighthouse.md`.
