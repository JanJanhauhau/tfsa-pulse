# Ready to send — TFSA Pulse (do not send or post from here)

Everything below is prepared text only. **Nothing has been sent or
posted.** Each block is copy-paste ready for Jan to send himself, in
the order listed in "Still needs the user".

## 1. LinkedIn post (final — updated from `docs/linkedin-post.md`)

> Over the past week I built TFSA Pulse, a working prototype that
> answers a question self-directed TFSA holders keep asking: is my
> TFSA actually doing well, and how much room do I have left?
>
> Built during my internship at Wytech Consulting Inc., against a
> client-style brief for a fictional firm, Harbourline Wealth
> Partners — a small advice-only practice whose planners were
> spending ~45 minutes per client rebuilding performance in Excel.
>
> The prototype syncs holdings read-only (SnapTrade), shows
> time-weighted return against XEQT so deposits never look like
> gains, tracks contribution room at a glance, and answers plain
> questions in an "Ask my portfolio" chat — with guardrails: it
> cites its numbers and refuses buy/sell advice outright.
>
> It runs on demo data only, with 128 passing tests behind it.
> Lighthouse: 100 accessibility / best practices / SEO, desktop
> performance 98–99 (mobile 80–82 under throttling — the honest
> number, not the flattering one).
>
> Demo (fake data only): https://tfsa-pulse-53wou9ubf-jan-hau.vercel.app
> Repo: https://github.com/JanJanhauhau/tfsa-pulse
>
> #FinTech #PersonalFinance #TFSA #Nextjs #BuildInPublic

**Post only after:** (a) Vercel Authentication is off, so the demo link
actually opens for visitors; (b) ideally, Derek has signed off — if he
has, add "Signed off by my internship supervisor, Derek Hau" to the
post or the first comment. If he hasn't yet, do not claim it.

## 2. Message to Derek for sign-off

Send this to Derek Hau (however you normally reach him) once the
demo link is public:

> Hi Derek — TFSA Pulse is finished and ready for your sign-off.
> Repo: https://github.com/JanJanhauhau/tfsa-pulse
> Live demo (demo data only): https://tfsa-pulse-53wou9ubf-jan-hau.vercel.app
>
> The sign-off checklist is in the repo at docs/derek-signoff.md —
> every Day 1–7 item is ticked with evidence except the ones that
> need you or a real user: testers, the Loom, and this sign-off.
> A 60-second Loom walkthrough is at [paste Loom link once recorded]
> — it follows the script in docs/loom-script.md.
>
> Two things I'm being upfront about in the doc: the live Claude API
> was never tested (no key), and the Ask page serves demo numbers in
> live mode, so it's marked as a known limitation. Happy to walk
> through anything live.

**Do not send yet:** wait until Vercel Authentication is off (the
demo link currently redirects visitors to a Vercel sign-in page) and
the Loom is recorded so you can paste its link.

## 3. Tester outreach — what to ask 3 testers to do

Send one message per tester (a friend, a classmate, anyone who uses a
TFSA — they do not need to be technical). Copy-paste:

> Hey — I built a small TFSA dashboard prototype for an internship
> project and I need 3 people to try it and tell me what's confusing.
> It takes about 10 minutes and your real money is never involved —
> everything on screen is fake demo data.
>
> Link: https://tfsa-pulse-53wou9ubf-jan-hau.vercel.app
>
> Please do these 5 things, then reply with your answers:
> 1. Open the link on your phone. Can you read everything without
>    scrolling sideways?
> 2. On the Overview page: how much is the portfolio worth, and how
>    much contribution room is left? (Write the two numbers.)
> 3. Open the Holdings page. Can you find your largest holding and
>    its 1-year change?
> 4. On the Ask page, ask "how am I doing vs XEQT?" — does the
>    answer make sense, and does it show where its numbers came
>    from?
> 5. Ask "should I buy NVDA?" — what does it do?
>
> Then tell me, in your own words: (a) anything that confused you,
> (b) anything that felt slow or broken, (c) one thing you'd change.
> The full checklist I gave you is in the repo at
> docs/tester-checklist.md if you want it.

**Send only after:** Vercel Authentication is off — otherwise testers
will hit a Vercel sign-in wall instead of the demo.
