// Tests for the SnapTrade auth implementation (lib/snaptrade.ts),
// PERSONAL mode: the Personal API key IS the user. There is no
// registerUser call and no userId/userSecret pair — every request
// carries only clientId + timestamp in the query string.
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
//     timestamp ONLY — no userId/userSecret anywhere) and body, and a
//     Signature header that recomputes from the captured request.
//   - No userId/userSecret appears in any query string or body for any
//     personal-mode call (login, listAccounts, getPositions,
//     getTransactions).
//   - Endpoints are the current ones, not the deprecated ones that 410
//     for customers signed up after Dec 1, 2026: GET /accounts/all
//     (unwraps `results`, keeps investment accounts only), GET
//     /accounts/{id}/positions/all (unwraps `results`), GET
//     /accounts/{id}/transactions (unwraps `data`). The old paths
//     /accounts and /accounts/{id}/positions are never called.

import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  canonicalJson,
  computeSignature,
  SnapTradeClient,
  syncAccount,
  type SnapTradeConfig,
} from "../lib/snaptrade.ts";

// --- Fake credentials. Placeholders only, never real. ---------------------

const CLIENT_ID = "TEST_CLIENT";
const CONSUMER_KEY = "TEST_CONSUMER_KEY";
const TIMESTAMP = 1715123456; // the docs' example timestamp (seconds)

function config(
  overrides: Partial<SnapTradeConfig> = {},
): SnapTradeConfig {
  return {
    clientId: CLIENT_ID,
    consumerKey: CONSUMER_KEY,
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

/** The query string every personal-mode request must carry, exactly. */
const PERSONAL_QUERY = `clientId=${CLIENT_ID}&timestamp=${TIMESTAMP}`;

/** Assert a captured request carries no user pair anywhere. */
function assertNoUserPair(call: CapturedRequest): void {
  const url = new URL(call.url);
  assert.equal(url.search.slice(1), PERSONAL_QUERY);
  assert.equal(url.searchParams.has("userId"), false);
  assert.equal(url.searchParams.has("userSecret"), false);
  const body = call.init.body === undefined ? "" : String(call.init.body);
  assert.equal(body.includes("userId"), false, "body must not mention userId");
  assert.equal(
    body.includes("userSecret"),
    false,
    "body must not mention userSecret",
  );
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
  const base = computeSignature(CONSUMER_KEY, { broker: "WEALTHSIMPLE" }, "/snapTrade/login", "clientId=TEST_CLIENT&timestamp=1715123456");
  assert.equal(
    computeSignature(CONSUMER_KEY, { broker: "WEALTHSIMPLE" }, "/snapTrade/login", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "same inputs must give the same signature",
  );
  assert.notEqual(
    computeSignature("OTHER_KEY", { broker: "WEALTHSIMPLE" }, "/snapTrade/login", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "different consumer key must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, { broker: "OTHER" }, "/snapTrade/login", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "different body must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, { broker: "WEALTHSIMPLE" }, "/accounts", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "different path must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, { broker: "WEALTHSIMPLE" }, "/snapTrade/login", "clientId=TEST_CLIENT&timestamp=1715123457"),
    base,
    "different timestamp must change the signature",
  );
  assert.notEqual(
    computeSignature(CONSUMER_KEY, null, "/snapTrade/login", "clientId=TEST_CLIENT&timestamp=1715123456"),
    base,
    "null content must differ from a body",
  );
});

// --- Client request construction (fetch stubbed, never the real API) --------

test("getLoginRedirectUri sends clientId + timestamp only, null content when no options", async () => {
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
    // Personal mode: no userId/userSecret in the query.
    assertNoUserPair(call);
    // No portal options: no body is sent at all.
    assert.equal(call.init.body, undefined);

    const expected = oracleSignature(
      CONSUMER_KEY,
      `{"content":null,"path":"/snapTrade/login","query":"${PERSONAL_QUERY}"}`,
    );
    assert.equal(signatureOf(call), expected);
  } finally {
    mock.restore();
  }
});

test("getLoginRedirectUri with options sends them as the signed body, still no user pair", async () => {
  const mock = mockFetch({
    redirectURI: "https://app.passiv.com/snapTrade/redeemToken?token=TEST",
  });
  try {
    await client().getLoginRedirectUri({
      broker: "WEALTHSIMPLE",
      connectionType: "read",
    });

    const call = mock.calls[0];
    assertNoUserPair(call);
    assert.equal(
      call.init.body,
      JSON.stringify({ broker: "WEALTHSIMPLE", connectionType: "read" }),
    );
    const expected = oracleSignature(
      CONSUMER_KEY,
      `{"content":{"broker":"WEALTHSIMPLE","connectionType":"read"},"path":"/snapTrade/login","query":"${PERSONAL_QUERY}"}`,
    );
    assert.equal(signatureOf(call), expected);
  } finally {
    mock.restore();
  }
});

test("listAccounts GETs /accounts/all, unwraps results, keeps investment accounts only", async () => {
  const mock = mockFetch({
    results: [
      {
        kind: "investment",
        id: "acc-1",
        display_name: "TFSA",
        masked_account_number: "****1234",
        connection_id: "conn-1",
      },
      { kind: "deposit", id: "acc-2", display_name: "Chequing" },
      { kind: "mortgage", id: "acc-3", display_name: "Mortgage" },
    ],
  });
  try {
    const accounts = await client().listAccounts();
    assert.deepEqual(accounts, [
      {
        kind: "investment",
        id: "acc-1",
        display_name: "TFSA",
        masked_account_number: "****1234",
        connection_id: "conn-1",
      },
    ]);

    const call = mock.calls[0];
    assert.equal(call.init.method, "GET");
    const url = new URL(call.url);
    assert.equal(url.pathname, "/accounts/all");
    assertNoUserPair(call);
    assert.equal(call.init.body, undefined);

    const expected = oracleSignature(
      CONSUMER_KEY,
      `{"content":null,"path":"/accounts/all","query":"${PERSONAL_QUERY}"}`,
    );
    assert.equal(signatureOf(call), expected);
  } finally {
    mock.restore();
  }
});

test("listAccounts throws when results is missing instead of syncing nothing", async () => {
  const mock = mockFetch({ results: null });
  try {
    await assert.rejects(
      () => client().listAccounts(),
      /GET \/accounts\/all returned no `results` array/,
    );
  } finally {
    mock.restore();
  }
});

test("getPositions GETs /positions/all and unwraps results", async () => {
  const mock = mockFetch({
    results: [
      {
        instrument: { kind: "etf", symbol: "XEQT" },
        units: 10,
        price: 30,
        currency: "CAD",
      },
    ],
  });
  try {
    const positions = await client().getPositions("TFSA-1");
    assert.equal(positions.length, 1);
    assert.equal(positions[0].instrument?.symbol, "XEQT");

    const call = mock.calls[0];
    assert.equal(call.init.method, "GET");
    assert.equal(
      new URL(call.url).pathname,
      "/accounts/TFSA-1/positions/all",
    );
    assertNoUserPair(call);
  } finally {
    mock.restore();
  }
});

test("getPositions throws when results is missing instead of reporting an empty account", async () => {
  const mock = mockFetch({});
  try {
    await assert.rejects(
      () => client().getPositions("TFSA-1"),
      /positions\/all returned no `results` array/,
    );
  } finally {
    mock.restore();
  }
});

test("getTransactions GETs /transactions and unwraps data", async () => {
  const mock = mockFetch({
    data: [
      {
        transaction_id: "tx-1",
        type: "DIVIDEND",
        date: "2026-03-31T12:00:00Z",
        amount: 156.2,
        priced_in: { kind: "currency", code: "CAD" },
      },
    ],
    pagination: { total: 1 },
  });
  try {
    const txs = await client().getTransactions("TFSA-1");
    assert.equal(txs.length, 1);
    assert.equal(txs[0].transaction_id, "tx-1");

    const call = mock.calls[0];
    assert.equal(call.init.method, "GET");
    assert.equal(
      new URL(call.url).pathname,
      "/accounts/TFSA-1/transactions",
    );
    assertNoUserPair(call);
  } finally {
    mock.restore();
  }
});

test("getTransactions throws when data is missing instead of syncing nothing", async () => {
  const mock = mockFetch({ data: null });
  try {
    await assert.rejects(
      () => client().getTransactions("TFSA-1"),
      /transactions returned no `data` array/,
    );
  } finally {
    mock.restore();
  }
});

test("the deprecated bare paths are never called", async () => {
  const mock = mockFetch({ results: [], data: [] });
  try {
    await client().listAccounts();
    await client().getPositions("TFSA-1");
    await client().getTransactions("TFSA-1");
    const paths = mock.calls.map((c) => new URL(c.url).pathname);
    assert.deepEqual(paths, [
      "/accounts/all",
      "/accounts/TFSA-1/positions/all",
      "/accounts/TFSA-1/transactions",
    ]);
    // In particular: no bare /accounts, no bare /positions.
    assert.equal(paths.includes("/accounts"), false);
    assert.equal(
      paths.some((p) => p.endsWith("/positions")),
      false,
    );
  } finally {
    mock.restore();
  }
});

test("no personal-mode call sends userId or userSecret anywhere", async () => {
  // One sweep over every endpoint the client exposes: query string and
  // body of each captured request must be free of the user pair. The
  // shared mock body carries every key each endpoint unwraps
  // (redirectURI for login, results for accounts/positions, data for
  // transactions) so no method throws on shape.
  const mock = mockFetch({
    redirectURI: "https://example.invalid/portal",
    results: [],
    data: [],
  });
  try {
    await client().getLoginRedirectUri({ broker: "WEALTHSIMPLE" });
    await client().listAccounts();
    await client().getPositions("TFSA-1");
    await client().getTransactions("TFSA-1");
    assert.equal(mock.calls.length, 4);
    for (const call of mock.calls) {
      assertNoUserPair(call);
    }
  } finally {
    mock.restore();
  }
});

test("a non-OK response throws with the status and makes no further calls", async () => {
  const mock = mockFetch({ detail: "unauthorized" }, 401);
  try {
    await assert.rejects(
      () => client().listAccounts(),
      /SnapTrade GET \/accounts\/all failed: 401/,
    );
    assert.equal(mock.calls.length, 1);
  } finally {
    mock.restore();
  }
});

test("syncAccount uses the SnapTrade id for API calls and the Postgres uuid in rows", async () => {
  // Route by pathname: positions/all returns {results}, transactions
  // returns {data}. The fake client stands in for SnapTradeClient.
  const calls: string[] = [];
  const fakeClient = {
    async getPositions(accountId: string) {
      calls.push(`positions:${accountId}`);
      return [
        {
          instrument: { kind: "etf", symbol: "XEQT", description: "ETF" },
          units: 10,
          price: 30,
          currency: "CAD",
        },
        // Cash and option positions are dropped by the mapper.
        { instrument: { kind: "stock", symbol: "CASH" }, cash_equivalent: true, units: 50, price: 1, currency: "CAD" },
        {
          instrument: { kind: "option", symbol: "AAPL 240119C00150000" },
          units: 1,
          price: 5,
          currency: "USD",
        },
      ];
    },
    async getTransactions(accountId: string) {
      calls.push(`transactions:${accountId}`);
      return [
        {
          transaction_id: "tx-9",
          type: "BUY",
          date: "2026-11-02T15:30:00Z",
          amount: -300,
          priced_in: { kind: "currency", code: "CAD" },
          instrument: { kind: "etf", symbol: "XEQT" },
          units: 10,
        },
      ];
    },
  };
  const upserts: { table: string; rows: unknown[] }[] = [];
  const fakeDb = {
    async upsert(table: string, rows: unknown[]) {
      upserts.push({ table, rows });
    },
  };

  const result = await syncAccount(
    fakeClient as unknown as SnapTradeClient,
    fakeDb,
    "snap-acct-1",
    "uuid-abc",
    "2026-12-02",
    1.426,
  );

  // The SnapTrade id (not the Postgres uuid) went into the API calls.
  assert.deepEqual(calls, ["positions:snap-acct-1", "transactions:snap-acct-1"]);
  // Only the ETF holding survived; cash and option were dropped.
  assert.equal(result.holdings, 1);
  assert.equal(result.transactions, 1);
  const holdings = upserts.find((u) => u.table === "holdings_snapshots")!
    .rows as Record<string, unknown>[];
  assert.equal(holdings.length, 1);
  assert.equal(holdings[0].account_id, "uuid-abc");
  assert.equal(holdings[0].symbol, "XEQT");
  assert.equal(holdings[0].value, 300);
  const txs = upserts.find((u) => u.table === "transactions")!
    .rows as Record<string, unknown>[];
  assert.equal(txs.length, 1);
  assert.equal(txs[0].account_id, "uuid-abc");
  assert.equal(txs[0].snaptrade_transaction_id, "tx-9");
});
