// "Ask my portfolio" chat UI — TFSA Pulse, Day 5.
//
// Client component ("use client" boundary): the text input, message list
// and POST to /api/ask all need browser interactivity. The server page
// (app/ask/page.tsx) renders the shell; this component owns the chat.

"use client";

import { useState } from "react";

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
};

const SUGGESTED_QUESTIONS = [
  "How am I doing vs XEQT?",
  "How much room do I have?",
  "What is my largest holding?",
  "How much did I get in dividends?",
];

export default function AskChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(question: string) {
    const trimmed = question.trim();
    if (!trimmed || loading) return;
    setError(null);
    setInput("");
    setLoading(true);
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      if (!res.ok) {
        throw new Error(`Ask failed: HTTP ${res.status}.`);
      }
      const data = (await res.json()) as { answer?: string };
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.answer ?? "I couldn't put together an answer just now.",
        },
      ]);
    } catch {
      setError("Couldn't reach the Ask service — please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {/* Message list */}
      <div className="mt-6 space-y-3" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-sm text-zinc-500">
            Ask about your TFSA — performance vs XEQT, your holdings, or your
            contribution room. Try one of the suggestions below.
          </p>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={
              m.role === "user"
                ? "ml-8 rounded-xl bg-emerald-700 px-4 py-2 text-sm text-white"
                : "mr-8 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm whitespace-pre-line text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            }
          >
            {m.text}
          </div>
        ))}
        {loading && (
          <p className="text-sm text-zinc-500">Checking your numbers…</p>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {/* Suggested questions */}
      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void send(q)}
            disabled={loading}
            className="rounded-full border border-zinc-300 px-3 py-1 text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input — buttons + explicit handler, no form submission */}
      <div className="mt-4 flex gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Ask about your portfolio
        </label>
        <input
          id="ask-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void send(input);
          }}
          placeholder="e.g. How am I doing vs XEQT?"
          disabled={loading}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="button"
          onClick={() => void send(input)}
          disabled={loading || input.trim() === ""}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          Ask
        </button>
      </div>

      <p className="mt-3 text-xs text-zinc-500">
        Informational only — not financial advice. TFSA Pulse can&apos;t give
        buy, sell, or hold recommendations.
      </p>
    </div>
  );
}
