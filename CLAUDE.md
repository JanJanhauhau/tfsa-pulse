# CLAUDE.md — TFSA Pulse

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS, deployed on Vercel
- Supabase (Postgres) for holdings snapshots, transactions, benchmarks, FX
- SnapTrade for read-only brokerage sync (Wealthsimple TFSA)
- Claude API for the AI weekly insight and "Ask my portfolio" chat
- Data flows one way: SnapTrade / market APIs → sync job → Postgres →
  dashboard and AI layer read only from Postgres

## Coding rules

- TypeScript strict; no `any` without a comment explaining why.
- **Write tests for all maths.** Every performance formula (time-weighted
  return, benchmark comparison, contribution room, dividends) gets unit
  tests against hand-checked numbers before it ships.
- Keep the public demo on fake data (`DEMO_MODE=true`). Real data runs
  locally only, or behind Supabase login.
- One screen at a time; commit daily with a meaningful message.
- If a stage runs over by more than 50%, cut scope rather than extend the
  timeline. Never skip tests or the security setup.

## Security rules

- **Never write secrets into code, logs, tests or fixtures; read them from
  env vars.**
- No login ID, password or API key ever goes into GitHub. Your Wealthsimple
  password never touches the code: you sign in once on SnapTrade's own
  connection screen.
- `.env*` is gitignored before the first commit; commit only `.env.example`
  with empty values.
- Store every key in `.env.local` (SnapTrade client ID, consumer key,
  user ID/secret, market data key, Claude API key). Production keys live in
  Vercel Environment Variables only.
- Turn on GitHub Secret Scanning and Push Protection in repo settings.
- Add a gitleaks pre-commit hook so a key is blocked before it leaves your
  laptop.
- Public demo runs with `DEMO_MODE=true` and fake data; real mode only
  locally or behind Supabase login.
- Never commit database dumps, CSV exports or screenshots with real
  balances.
- Never send account numbers or personal identifiers to the Claude API;
  send only holdings and numbers.
- If a key leaks: rotate it immediately in that provider's dashboard.
  Deleting the commit is not enough, because Git history keeps it.
