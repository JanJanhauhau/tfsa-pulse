import Nav from "@/components/nav";
import AskChat from "@/components/ask-chat";
import { DEMO_PORTFOLIO } from "@/lib/demo-data";

/** "Ask my portfolio" page — Day 5 AI layer. */
export default function AskPage() {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        {/* Demo-mode banner — the public site must never show real money */}
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          DEMO DATA — realistic fake numbers for the public demo. No real
          balances. As of {DEMO_PORTFOLIO.asOf}.
        </p>

        <Nav current="/ask" />

        <header className="mt-6">
          <h1 className="text-3xl font-bold tracking-tight">Ask my portfolio</h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">
            Plain-language answers from your TFSA numbers — performance,
            holdings, and contribution room.
          </p>
        </header>

        <AskChat />

        <footer className="mt-8 text-center text-xs text-zinc-400">
          TFSA Pulse · Day 5 AI layer · Demo mode · Built against a
          client-style brief (fictional client) at Wytech Consulting Inc.
        </footer>
      </main>
    </div>
  );
}
