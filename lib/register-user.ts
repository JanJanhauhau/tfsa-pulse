// One-time SnapTrade user registration for the local live sync.
//
// SnapTrade's API is keyed by clientId/consumerKey, but every user-scoped
// call also needs a userId/userSecret pair that belongs to that client
// id. This flow registers one user, fetches its Connection Portal URL,
// and tells the caller exactly what to put in .env.local.
//
//   - userId is a fresh UUID (docs: unique, immutable, not an email).
//   - userSecret is generated once by registerUser — SnapTrade never
//     shows it again. The CLI prints it to the terminal only; it is
//     never written to any file by this code.
//   - The portal URL expires after 5 minutes — open it right away and
//     link Wealthsimple (read-only) there. A Wealthsimple link made in
//     SnapTrade's personal dashboard does NOT carry over to this API
//     user; the portal URL from this step is the link that counts.
//
// The client is built twice on purpose: registerUser needs no user pair,
// but getLoginRedirectUri is user-scoped, so the second client is built
// with the pair registerUser just returned.

import { randomUUID } from "node:crypto";
import type {
  SnapTradeConfig,
  SnapTradeLoginResponse,
  SnapTradeUserCredentials,
} from "./snaptrade.ts";

/** The two SnapTrade calls the registration flow needs. SnapTradeClient satisfies this. */
export type SnapTradeRegistrar = {
  registerUser(userId: string): Promise<SnapTradeUserCredentials>;
  getLoginRedirectUri(): Promise<SnapTradeLoginResponse>;
};

export type SnapTradeClientFactory = (
  config: SnapTradeConfig,
) => SnapTradeRegistrar;

export type RegistrationResult = {
  userId: string;
  userSecret: string;
  portalUrl: string;
};

export async function registerSnapTradeUser(
  baseConfig: SnapTradeConfig,
  makeClient: SnapTradeClientFactory,
  generateId: () => string = randomUUID,
): Promise<RegistrationResult> {
  const userId = generateId();
  const { userSecret } = await makeClient(baseConfig).registerUser(userId);
  const authedConfig: SnapTradeConfig = { ...baseConfig, userId, userSecret };
  const { redirectURI } = await makeClient(authedConfig).getLoginRedirectUri();
  return { userId, userSecret, portalUrl: redirectURI };
}

/** The exact .env.local lines for the registered pair. */
export function envLocalLines(result: RegistrationResult): string {
  return (
    `SNAPRADE_USER_ID=${result.userId}\n` +
    `SNAPRADE_USER_SECRET=${result.userSecret}`
  );
}
