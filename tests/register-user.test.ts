// Tests for the SnapTrade user-registration flow (lib/register-user.ts).
//
// Run with: npm test
// Node's built-in node:test + node:assert — no new dependencies.
// The SnapTrade client is stubbed: no test ever hits api.snaptrade.com.
// All values are fake. What is checked:
//   - registerSnapTradeUser registers the generated id, then fetches the
//     portal URL with a client built from the returned pair.
//   - envLocalLines prints exactly the two .env.local lines.

import test from "node:test";
import assert from "node:assert/strict";
import {
  envLocalLines,
  registerSnapTradeUser,
  type SnapTradeClientFactory,
  type SnapTradeRegistrar,
} from "../lib/register-user.ts";
import type { SnapTradeConfig } from "../lib/snaptrade.ts";

const BASE_CONFIG: SnapTradeConfig = {
  clientId: "TEST_CLIENT",
  consumerKey: "TEST_CONSUMER_KEY",
  userId: null,
  userSecret: null,
  apiUrl: "https://api.snaptrade.com",
};

type FactoryCall = {
  config: SnapTradeConfig;
  method: "registerUser" | "getLoginRedirectUri";
  arg?: string;
};

function makeStub() {
  const calls: FactoryCall[] = [];
  const factory: SnapTradeClientFactory = (config) => {
    const registrar: SnapTradeRegistrar = {
      registerUser: async (userId: string) => {
        calls.push({ config, method: "registerUser", arg: userId });
        return { userId, userSecret: "SECRET-GENERATED-ONCE" };
      },
      getLoginRedirectUri: async () => {
        calls.push({ config, method: "getLoginRedirectUri" });
        return { redirectURI: "https://example.invalid/portal/abc123" };
      },
    };
    return registrar;
  };
  return { calls, factory };
}

test("registerSnapTradeUser registers the generated id and returns the pair and portal URL", async () => {
  const { calls, factory } = makeStub();
  const result = await registerSnapTradeUser(
    BASE_CONFIG,
    factory,
    () => "fixed-uuid-1",
  );
  assert.deepEqual(result, {
    userId: "fixed-uuid-1",
    userSecret: "SECRET-GENERATED-ONCE",
    portalUrl: "https://example.invalid/portal/abc123",
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, "registerUser");
  assert.equal(calls[0].arg, "fixed-uuid-1");
});

test("getLoginRedirectUri is called on a client built with the returned pair", async () => {
  const { calls, factory } = makeStub();
  await registerSnapTradeUser(BASE_CONFIG, factory, () => "fixed-uuid-1");
  // First client has no user pair (register needs none).
  assert.equal(calls[0].config.userId, null);
  assert.equal(calls[0].config.userSecret, null);
  // Second client carries the pair registerUser just returned.
  assert.equal(calls[1].method, "getLoginRedirectUri");
  assert.equal(calls[1].config.userId, "fixed-uuid-1");
  assert.equal(calls[1].config.userSecret, "SECRET-GENERATED-ONCE");
  assert.equal(calls[1].config.clientId, "TEST_CLIENT");
});

test("envLocalLines prints exactly the two .env.local lines", () => {
  assert.equal(
    envLocalLines({
      userId: "fixed-uuid-1",
      userSecret: "SECRET-GENERATED-ONCE",
      portalUrl: "https://example.invalid/portal/abc123",
    }),
    "SNAPRADE_USER_ID=fixed-uuid-1\nSNAPRADE_USER_SECRET=SECRET-GENERATED-ONCE",
  );
});
