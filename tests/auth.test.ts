// Tests for the Day 6 auth scaffolding (lib/auth.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
//
// All tests run with auth DISABLED: the env is forced to demo mode
// with no Supabase vars before import, so no network call is ever
// made and no @supabase/supabase-js package is needed (it is not
// installed). A later section mutates the env after import to check
// the live isAuthDisabled() check and the "client not installed"
// path — the import-time `authDisabled` snapshot is NOT expected to
// follow those mutations (documented in lib/auth.ts).

import test from "node:test";
import assert from "node:assert/strict";

// Force the disabled state before importing lib/auth.ts.
process.env.DEMO_MODE = "true";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

import {
  AUTH_CLIENT_MISSING_MESSAGE,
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
// 3. Env vars present but package not installed: no throw, clear message
// ---------------------------------------------------------------------------

test("isAuthDisabled: false when env vars are set and DEMO_MODE is off", () => {
  delete process.env.DEMO_MODE;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key-for-test-only";
  assert.strictEqual(isAuthDisabled(), false);
});

test("getSession: null when the client package is not installed", async () => {
  // Env is set from the previous test, DEMO_MODE is off — but
  // @supabase/supabase-js is not installed, so the lazy import fails
  // and getSession() must still return null, not throw.
  assert.strictEqual(await getSession(), null);
});

test("signInWithEmail: client-missing message when env is set but package is absent", async () => {
  const result = await signInWithEmail("demo@example.com", "not-a-real-password");
  assert.strictEqual(result.ok, false);
  if (result.ok) assert.fail("expected the client-missing result");
  assert.strictEqual(result.disabled, false);
  assert.strictEqual(result.error, AUTH_CLIENT_MISSING_MESSAGE);
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.DEMO_MODE = "true";
});
