// Tests for the SnapTrade auth implementation (lib/snaptrade.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
// All credentials here are FAKE placeholders (the docs' own example
// values and made-up test strings). No test ever hits api.snaptrade.com:
// fetch is stubbed and every captured request is inspected instead.
//
// What is checked:
//   - canonicalJson produces exactly the canonical string the SnapTrade
//     docs describe (keys sorted at every level, no whitespace), on the
//     docs' own /symbols example.
//   - computeSignature is deterministic, 32-byte HMAC-SHA256 Base64, and
//     matches an independent oracle: node:crypto run directly over the
//     literal canonical string (the oracle does not reuse the code under
//     test, so a wiring mistake in the payload shows up here).
//   - The client sends the right method, path, query (clientId +
//     timestamp + userId/userSecret for user-scoped calls) and body, and
//     a Signature header that recomputes from the captured request.

import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  canonicalJson,
  computeSignature,
  SnapTradeClient,
  type SnapTradeConfig,
} from "../lib/snaptrade.ts";

// --- Fake credentials. Placeholders only, never real. ---------------------

const CLIENT_ID = "TEST_CLIENT";
const CONSUMER_KEY = "TEST_CONSUMER_KEY";
const USER_ID = "test-user-1";
const USER_SECRET = "TEST_SECRET";
const TIMESTAMP = 1715123456; // the docs' example timestamp (seconds)

function config(
  overrides: Partial<SnapTradeConfig> = {},
): SnapTradeConfig {
  return {
    clientId: CLIENT_ID,
    consumerKey: CONSUMER_KEY,
    userId: USER_ID,
    userSecret: USER_SECRET,
    apiUrl: "https://api.snaptrade.com",
    ...overrides,
  };
}

function client(overrides: Partial<SnapTradeConfig> = {}): SnapTradeClient {
  return new SnapTradeClient(config(overrides), { now: () => TIMESTAMP });
}

/** Independent oracle: HMAC-SHA256 over a literal canonical string. */
function oracleSignature(consumerKey: string, canonical: string): string {
  return createHmac("sha256", consumerKey)
    .update(canonical, "utf8")
    .digest("base64");
}

// --- Mock fetch -------------------------------------------------------------

type CapturedRequest = { url: string; init: RequestInit };

function mockFetch(responseBody: unknown, status = 200): {
  calls: CapturedRequest[];
  restore: () => void;
} {
  const calls: CapturedRequest[] = [];
  const originalFetch = globalThis.fetch;
  const stub = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    calls.push({ url: String(input), init: init ?? {} });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => responseBody,
    } as Response;
  }) as typeof fetch;
  globalThis.fetch = stub;
  return {
    calls,
    restore() {
      globalThis.fetch = originalFetch;
    },
  };
}

function signatureOf(call: CapturedRequest): string {
  const headers = call.init.headers as Record<string, string>;
  return headers.Signature;
}

// --- canonicalJson ----------------------------------------------------------

test("canonicalJson matches the docs' /symbols example exactly", () => {
  // Docs (request-signatures): payload {content, path, query}, keys
  // sorted alphabetically, no whitespace. The example request is
  // POST /symbols?clientId=YOUR_CLIENT_ID&timestamp=1715123456 with
  // body {"substring":"AAPL"}.
  const actual = canonicalJson({
    content: { substring: "AAPL" },
    path: "/symbols",
    query: "clientId=YOUR_CLIENT_ID&timestamp=1715123456",
  });
  assert.equal(
    actual,
    '{"content":{"substring":"AAPL"},"path":"/symbols","query":"clientId=YOUR_CLIENT_ID&timestamp=1715123456"}',
  );
});

test("canonicalJson sorts keys at every level and keeps array order", () => {
  assert.equal(
    canonicalJson({ b: { z: 1, a: 2 }, a: [{ d: 4, c: 3 }] }),
    '{"a":[{"c":3,"d":4}],"b":{"a":2,"z":1}}',
  );
});

test("canonicalJson passes null through for empty bodies", () => {
  assert.equal(
    canonicalJson({ content: null, path: "/accounts", query: "clientId=X" }),
    '{"content":null,"path":"/accounts","query":"clientId=X"}',
  );
});

// --- computeSignature -------------------------------------------------------

test("computeSignature matches the independent oracle on the docs example", () => {
  // The docs publish no expected signature value (their examples use
  // YOUR_CONSUMER_KEY placeholders), so the check is against node:crypto
  // run directly over the literal canonical string.
  const canonical =
    '{"content":{"substring":"AAPL"},"path":"/symbols","query":"clientId=YOUR_CLIENT_ID&timestamp=1715123456"}';
  const expected = oracleSignature("YOUR_CONSUMER_KEY", canonical);
  const actual = computeSignature(
    "YOUR_CONSUMER_KEY",
    { substring: "AAPL" },
    "/symbols",
    "clientId=YOUR_CLIENT_ID&timestamp=1715123456",
  );
  assert.equal(actual, expected);
  // A signature is a 32-byte HMAC digest, Base64-encoded.
  assert.equal(Buffer.from(actual, "base64").length, 32);
});

test("computeSignature is deterministic and sensitive to every input", () => {
  const base = computeSignature(CONSUMER_KEY, { userId: USER_ID }, "/snapTrade/registerUser", "clientId=TEST_CLIENT&timestamp=1715123456");
  assert.equal(
    computeSignature(CONSUMER_KEY, { userId: USER_ID }, "/snapTrade/registerUser", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "same inputs must give the same signature",
  );
  assert.notEqual(
    computeSignature("OTHER_KEY", { userId: USER_ID }, "/snapTrade/registerUser", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "different consumer key must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, { userId: "someone-else" }, "/snapTrade/registerUser", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "different body must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, { userId: USER_ID }, "/snapTrade/login", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "different path must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, { userId: USER_ID }, "/snapTrade/registerUser", "clientId=TEST_CLIENT&timestamp=1715123457"),
    base,
    "different timestamp must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, null, "/snapTrade/registerUser", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "null content must differ from a body",
  );
});

// --- Client request construction (fetch stubbed, never the real API) --------

test("registerUser POSTs to /snapTrade/registerUser with a verifiable signature", async () => {
  const mock = mockFetch({ userId: USER_ID, userSecret: USER_SECRET });
  try {
    const result = await client({ userId: null, userSecret: null }).registerUser(USER_ID);
    assert.deepEqual(result, { userId: USER_ID, userSecret: USER_SECRET });

    assert.equal(mock.calls.length, 1);
    const call = mock.calls[0];
    assert.equal(call.init.method, "POST");
    const url = new URL(call.url);
    assert.equal(url.origin, "https://api.snaptrade.com");
    assert.equal(url.pathname, "/snapTrade/registerUser");
    // Register runs before any user exists: no userId/userSecret in query.
    assert.equal(
      url.search.slice(1),
      `clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}`,
    );
    assert.equal(call.init.body, JSON.stringify({ userId: USER_ID }));

    const expected = oracleSignature(
      CONSUMER_KEY,
      `{"content":{"userId":"${USER_ID}"},"path":"/snapTrade/registerUser","query":"clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}"}`,
    );
    assert.equal(signatureOf(call), expected);
  } finally {
    mock.restore();
  }
});

test("getLoginRedirectUri sends user creds in the query and null content when no options", async () => {
  const redirect = "https://app.passiv.com/snapTrade/redeemToken?token=TEST&clientId=TEST_CLIENT";
  const mock = mockFetch({ redirectURI: redirect });
  try {
    const result = await client().getLoginRedirectUri();
    assert.deepEqual(result, { redirectURI: redirect });

    assert.equal(mock.calls.length, 1);
    const call = mock.calls[0];
    assert.equal(call.init.method, "POST");
    const url = new URL(call.url);
    assert.equal(url.pathname, "/snapTrade/login");
    assert.equal(
      url.search.slice(1),
      `clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}&userId=${USER_ID}&userSecret=${USER_SECRET}`,
    );
    // No portal options: no body is sent at all.
    assert.equal(call.init.body, undefined);

    const expected = oracleSignature(
      CONSUMER_KEY,
      `{"content":null,"path":"/snapTrade/login","query":"clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}&userId=${USER_ID}&userSecret=${USER_SECRET}"}`,
    );
    assert.equal(signatureOf(call), expected);
  } finally {
    mock.restore();
  }
});

test("getLoginRedirectUri with options sends them as the signed body", async () => {
  const mock = mockFetch({
    redirectURI: "https://app.passiv.com/snapTrade/redeemToken?token=TEST",
  });
  try {
    await client().getLoginRedirectUri({
      broker: "WEALTHSIMPLE",
      connectionType: "read",
    });

    const call = mock.calls[0];
    assert.equal(
      call.init.body,
      JSON.stringify({ broker: "WEALTHSIMPLE", connectionType: "read" }),
    );
    const expected = oracleSignature(
      CONSUMER_KEY,
      `{"content":{"broker":"WEALTHSIMPLE","connectionType":"read"},"path":"/snapTrade/login","query":"clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}&userId=${USER_ID}&userSecret=${USER_SECRET}"}`,
    );
    assert.equal(signatureOf(call), expected);
  } finally {
    mock.restore();
  }
});

test("listAccounts GETs /accounts with user creds in the query", async () => {
  const mock = mockFetch([{ id: "acc-1", name: "TFSA" }]);
  try {
    const accounts = await client().listAccounts();
    assert.deepEqual(accounts, [{ id: "acc-1", name: "TFSA" }]);

    const call = mock.calls[0];
    assert.equal(call.init.method, "GET");
    const url = new URL(call.url);
    assert.equal(url.pathname, "/accounts");
    assert.equal(
      url.search.slice(1),
      `clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}&userId=${USER_ID}&userSecret=${USER_SECRET}`,
    );
    assert.equal(call.init.body, undefined);

    const expected = oracleSignature(
      CONSUMER_KEY,
      `{"content":null,"path":"/accounts","query":"clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}&userId=${USER_ID}&userSecret=${USER_SECRET}"}`,
    );
    assert.equal(signatureOf(call), expected);
  } finally {
    mock.restore();
  }
});

test("getPositions and getTransactions use the account path with user creds", async () => {
  const mock = mockFetch([]);
  try {
    await client().getPositions("TFSA-1");
    await client().getTransactions("TFSA-1");
    assert.equal(mock.calls.length, 2);
    assert.equal(
      new URL(mock.calls[0].url).pathname,
      "/accounts/TFSA-1/positions",
    );
    assert.equal(
      new URL(mock.calls[1].url).pathname,
      "/accounts/TFSA-1/transactions",
    );
    for (const call of mock.calls) {
      assert.equal(call.init.method, "GET");
      assert.ok(new URL(call.url).searchParams.get("userId") === USER_ID);
    }
  } finally {
    mock.restore();
  }
});

test("user-scoped calls fail fast naming the missing env var", async () => {
  const noUser = client({ userId: null, userSecret: null });
  await assert.rejects(
    () => noUser.listAccounts(),
    /SNAPRADE_USER_ID/,
    "missing userId must name SNAPRADE_USER_ID",
  );
  const noSecret = client({ userId: USER_ID, userSecret: null });
  await assert.rejects(
    () => noSecret.listAccounts(),
    /SNAPRADE_USER_SECRET/,
    "missing userSecret must name SNAPRADE_USER_SECRET",
  );
});

test("a non-OK response throws with the status and makes no further calls", async () => {
  const mock = mockFetch({ detail: "unauthorized" }, 401);
  try {
    await assert.rejects(
      () => client().listAccounts(),
      /SnapTrade GET \/accounts failed: 401/,
    );
    assert.equal(mock.calls.length, 1);
  } finally {
    mock.restore();
  }
});
