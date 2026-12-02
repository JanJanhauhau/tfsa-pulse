// Route handler for "Ask my portfolio" — TFSA Pulse, Day 5.
//
// POST /api/ask { question: string } -> { answer: string }
// Calls askPortfolio (lib/ask.ts). The handler itself never touches the
// Anthropic API directly, and never logs the question or the key.

import { askPortfolio } from "@/lib/ask";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }
  const question =
    body !== null &&
    typeof body === "object" &&
    "question" in body &&
    typeof (body as { question: unknown }).question === "string"
      ? (body as { question: string }).question
      : "";
  if (question.trim() === "") {
    return Response.json(
      { error: "A non-empty 'question' string is required." },
      { status: 400 },
    );
  }
  const answer = await askPortfolio(question);
  return Response.json({ answer });
}
