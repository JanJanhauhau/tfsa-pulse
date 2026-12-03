# Derek sign-off — TFSA Pulse

For Jan to take to Derek (Wytech Consulting Inc.). Nothing here has
been sent to anyone — this is a checklist for an in-person review.

## What Derek reviews

- [ ] **README** (`README.md`) — the problem, what the prototype
      does, the architecture, the honest "How I used Claude Code"
      section, and the "Still needs the user" list. Every figure
      re-checked against the code on Day 7.
- [ ] **Demo walkthrough** — Overview (`/`), Holdings (`/holdings`),
      Ask (`/ask`) on demo data. Suggested script:
      `docs/loom-script.md` (~60 seconds). The amber DEMO DATA
      banner is visible on every page.
- [ ] **Test suite passing** — `npm test`: 128 tests (26 AI + 13 auth
      + 46 performance + 17 SnapTrade + 12 Supabase DB + 14 live-data),
      plus `npm run build` and `npm run typecheck` green. Every
      performance formula is unit tested against hand-checked numbers.
- [ ] **Security posture**
  - [ ] No secrets anywhere in the code, logs, tests, or fixtures;
        all keys come from env vars (`.env.local`, never committed).
  - [ ] Demo data only — the public demo shows fake numbers; no real
        balances, accounts, or credentials.
  - [ ] RLS on: tables have row-level security with a SELECT-only
        policy for the anon key, so the publishable key can never
        write; the local sync writes with the service-role key
        (`SUPABASE_SERVICE_ROLE_KEY`, never `NEXT_PUBLIC_`, never
        deployed), which bypasses RLS.
  - [ ] Read-only sync by design: SnapTrade connection is read-only,
        no trading; auth is implemented from the SnapTrade docs
        (HMAC-SHA256 request signature), and `npm run sync` only runs
        with DEMO_MODE=false and keys in `.env.local`.
  - [ ] Gitleaks config + pre-commit hook (`.githooks/pre-commit`; enable
        with `git config core.hooksPath .githooks` after installing
        gitleaks); GitHub Secret Scanning + Push Protection still to be
        turned on in repo settings (a user step).
  - [ ] AI guardrails: informational only, no buy/sell advice, no
        account numbers or personal identifiers sent to the Claude
        API; Ask refuses trading instructions and advice requests
        (verified by `tests/ai.test.ts` and `docs/ai-eval.md`).
- [ ] **Known gaps, stated plainly** — GitHub repo and Supabase
      project done 2 Dec (migration + seed applied and verified);
      Wealthsimple linked on SnapTrade and the first live sync run
      Dec 2; Vercel deploy live in demo mode (note: Vercel
      Authentication is still on, so the demo link is not public yet —
      Jan needs to turn it off); security lockdown done Dec 2 (RLS +
      SELECT-only anon policy, sync on the service-role key, verified
      end-to-end); Lighthouse run Dec 2 (desktop 98–99 performance,
      100 accessibility; mobile 80–82 — see `docs/lighthouse.md`);
      screenshots/GIF captured; Figma sketches drafted as images in
      `docs/figma/` (not Figma files yet). Still open: live Claude API
      never tested (no key exists); the Ask page still serves demo
      numbers in live mode (a documented known limitation — do not
      use Ask live); no testers recruited yet; no Loom recorded;
      nothing posted. See README "Still needs the user".

## Sign-off

> I reviewed the TFSA Pulse prototype (README, demo walkthrough,
> test suite, and security posture above) and am happy for Jan to
> proceed with: recording the Loom / posting on LinkedIn / sharing
> the repo publicly *(circle as applicable)*.
>
> Name: ______________________ Date: __________
>
> Notes / conditions: ________________________________________
