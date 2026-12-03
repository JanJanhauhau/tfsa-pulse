# Lighthouse — TFSA Pulse

## How it was run

- **Date:** Dec 2, 2026
- **Target:** the local production build (`npm run build` + `npm run start`,
  `DEMO_MODE=true`) at `http://localhost:3000` — the same code and demo data
  as the Vercel deploy.
- **Why local, not the Vercel URL:** the deployed URL
  (`https://tfsa-pulse-53wou9ubf-jan-hau.vercel.app`) is currently behind
  Vercel Authentication (SSO) — an unauthenticated request gets a 302 to
  `vercel.com/sso-api`, and a fetch gets 403. Lighthouse cannot audit a
  login wall. **Jan must turn Vercel Authentication off** (Vercel dashboard
  → project Settings → Deployment Protection → disable Vercel
  Authentication) and then re-run Lighthouse against the live URL to
  confirm the production scores.
- **Tool:** `npx lighthouse` (v12+) with the Playwright Chromium binary
  (`Google Chrome for Testing 159`), `--chrome-flags="--headless
  --no-sandbox --disable-gpu"`. Mobile = default Lighthouse mobile
  emulation (Moto G, Slow 4G, 4× CPU throttle). Desktop = `--preset=desktop`.

## Final scores (after fixes, Dec 2, 2026)

### Mobile (default)

| Page | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Overview (`/`) | 81 | 100 | 100 | 100 | 1.0 s | 800 ms | 0 |
| Holdings (`/holdings`) | 82 | 100 | 100 | 100 | 0.9 s | 720 ms | 0 |
| Ask (`/ask`) | 80 | 100 | 100 | 100 | 0.7 s | 880 ms | 0 |

### Desktop (`--preset=desktop`)

| Page | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Overview (`/`) | 98 | 100 | 100 | 100 | 0.3 s | 120 ms | 0 |
| Holdings (`/holdings`) | 99 | 100 | 100 | 100 | 0.2 s | 90 ms | 0 |
| Ask (`/ask`) | 98 | 100 | 100 | 100 | 0.2 s | 130 ms | 0 |

## What the mobile performance gap is (and isn't)

Mobile performance sits at 80–82, below the 90 target, and it is **not**
an app-code problem anymore:

- **LCP is 0.7–1.0 s** and **CLS is 0** on every page — the content itself
  paints fast and never shifts.
- The entire gap is **Total Blocking Time (720–880 ms)** from evaluating
  the Next.js/React framework JavaScript under Lighthouse's 4× CPU
  throttle on a shared 1.5-CPU VM. The page ships ~72 KiB of framework
  JS; ~30 KiB of it is flagged "unused" by Lighthouse, but it is
  framework code the app cannot remove. There are no images, no
  third-party scripts, and no render-blocking resources left.
- Scores are noisy on this VM: across three mobile runs, Holdings swung
  85 → 74 → 82 and Ask 89 → 95 → 80, with TBT moving ±200 ms between
  identical builds. Desktop — no CPU throttle — is 98–99 on all three
  pages, which is the stable read on the code.
- **No score was gamed.** Nothing was done to Lighthouse specifically;
  the fixes below are real accessibility and loading fixes.

## Fixes made from the Lighthouse findings (Dec 2, 2026)

1. **Colour contrast (accessibility 90–95 → 100 on all pages).**
   `text-emerald-600` on white is 3.66:1 — too low for small text.
   All small emerald text is now `text-emerald-700` (5.04:1); the Ask
   button and user bubble are `bg-emerald-700` for the same reason (white
   on emerald-600 is also 3.66:1; the audit skipped the button only
   because it was disabled at audit time). Footer text is now
   `text-zinc-500` instead of `text-zinc-400`.
2. **Links relying on colour alone (accessibility 95 → 100 on Holdings).**
   The demo-state links ("empty state" / "error state") were
   `hover:underline` only; they are now always underlined.
3. **Unused font (performance).** `Geist_Mono` was loaded in
   `app/layout.tsx` but never used anywhere; removed, and
   `--font-mono` in `app/globals.css` now points at a system mono stack.
4. **Render-blocking CSS (LCP 2.7–2.9 s → 0.7–1.0 s).**
   `experimental.inlineCss: true` in `next.config.ts` inlines the small
   Tailwind stylesheet into the HTML (production builds only), removing
   the CSS `<link>` from the critical path. The doc for the flag is in
   `node_modules/next/dist/docs/app/api-reference/config/next-config-js/inlineCss.md`.

## Re-run

```sh
npm run build
DEMO_MODE=true npm run start -- --port 3000   # in one terminal
npx lighthouse http://localhost:3000/ --output=json --output-path=/tmp/lh.json \
  --chrome-flags="--headless --no-sandbox"     # needs a Chrome binary; set CHROME_PATH
```

Or against the live URL once Vercel Authentication is off:

```sh
npx lighthouse https://tfsa-pulse-53wou9ubf-jan-hau.vercel.app/ --chrome-flags="--headless --no-sandbox"
```
