// Tests for the Day 6 auth scaffolding (lib/auth.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
//
// All tests run with auth DISABLED: the env is forced to demo mode
// with no Supabase vars before import, so no network call is ever
// made. A later section mutates the env after import to check the
// live isAuthDisabled() check and the unreachable-Supabase behaviour
// (the package is installed now, so the client is created and the
// fake URL fails) — the import-time `authDisabled` snapshot is NOT
// expected to follow those mutations (documented in lib/auth.ts).

import test from "node:test";
import assert from "node:assert/strict";

// Force the disabled state before importing lib/auth.ts.
process.env.DEMO_MODE = "true";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

import {
  AUTH_DISABLED_MESSAGE,
  authDisabled,
  getSession,
  isAuthDisabled,
  requireAuth,
  signInWithEmail,
  signOut,
} from "../lib/auth.ts";

// ---------------------------------------------------------------------------
// 1. Disabled in demo mode (import-time state)
// ---------------------------------------------------------------------------

test("authDisabled: true in demo mode with no Supabase env vars", () => {
  assert.strictEqual(authDisabled, true);
});

test("isAuthDisabled: true in demo mode with no Supabase env vars", () => {
  assert.strictEqual(isAuthDisabled(), true);
});

test("AUTH_DISABLED_MESSAGE: names the missing vars, contains no values", () => {
  assert.match(AUTH_DISABLED_MESSAGE, /not configured/i);
  assert.match(AUTH_DISABLED_MESSAGE, /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(AUTH_DISABLED_MESSAGE, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
});

test("getSession: null when auth is disabled", async () => {
  assert.strictEqual(await getSession(), null);
});

test("signInWithEmail: disabled result, does not throw", async () => {
  const result = await signInWithEmail("demo@example.com", "not-a-real-password");
  assert.strictEqual(result.ok, false);
  if (result.ok) assert.fail("expected the disabled result");
  assert.strictEqual(result.disabled, true);
  assert.strictEqual(result.error, AUTH_DISABLED_MESSAGE);
});

test("signOut: disabled result, does not throw", async () => {
  const result = await signOut();
  assert.strictEqual(result.ok, false);
  if (result.ok) assert.fail("expected the disabled result");
  assert.strictEqual(result.disabled, true);
  assert.strictEqual(result.error, AUTH_DISABLED_MESSAGE);
});

test("requireAuth: disabled result, does not throw", async () => {
  const result = await requireAuth();
  assert.strictEqual(result.ok, false);
  if (result.ok) assert.fail("expected the disabled result");
  assert.strictEqual(result.disabled, true);
  assert.strictEqual(result.error, AUTH_DISABLED_MESSAGE);
});

// ---------------------------------------------------------------------------
// 2. Disabled with missing env vars, even outside demo mode (live check)
// ---------------------------------------------------------------------------

test("isAuthDisabled: true when DEMO_MODE is off but env vars are missing", () => {
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  assert.strictEqual(isAuthDisabled(), true);
  process.env.DEMO_MODE = "true";
});

test("getSession: still null with missing env vars outside demo mode", async () => {
  delete process.env.DEMO_MODE;
  assert.strictEqual(await getSession(), null);
  process.env.DEMO_MODE = "true";
});

test("signInWithEmail: disabled result with missing env vars outside demo mode", async () => {
  delete process.env.DEMO_MODE;
  const result = await signInWithEmail("demo@example.com", "not-a-real-password");
  assert.strictEqual(result.ok, false);
  if (result.ok) assert.fail("expected the disabled result");
  assert.strictEqual(result.disabled, true);
  assert.strictEqual(result.error, AUTH_DISABLED_MESSAGE);
  process.env.DEMO_MODE = "true";
});

// ---------------------------------------------------------------------------
// 3. Env vars present and package installed: no throw when Supabase is
//    unreachable (fake URL) — the client call fails, the functions
//    return a failed result instead.
// ---------------------------------------------------------------------------

test("isAuthDisabled: false when env vars are set and DEMO_MODE is off", () => {
  delete process.env.DEMO_MODE;
  // 127.0.0.1:1 refuses connections immediately — the client call
  // fails fast with no DNS lookup and no retry, so the test never
  // waits on a real network timeout.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:1";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key-for-test-only";
  assert.strictEqual(isAuthDisabled(), false);
});

test("getSession: null when Supabase is unreachable", async () => {
  // Env is set from the previous test, DEMO_MODE is off — the package
  // is installed now, so the client is created, but the URL refuses
  // connections, so getSession() must still return null, not throw.
  assert.strictEqual(await getSession(), null);
});

test("signInWithEmail: failed result (not a throw) when Supabase is unreachable", async () => {
  const result = await signInWithEmail("demo@example.com", "not-a-real-password");
  assert.strictEqual(result.ok, false);
  if (result.ok) assert.fail("expected the failed result");
  assert.strictEqual(result.disabled, false);
  assert.equal(typeof result.error, "string");
  assert.ok(result.error.length > 0);
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.DEMO_MODE = "true";
});
