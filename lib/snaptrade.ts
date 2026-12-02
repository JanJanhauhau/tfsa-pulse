// SnapTrade sync — read-only brokerage sync (Wealthsimple TFSA).
//
// Auth is implemented from the official SnapTrade docs
// (https://docs.snaptrade.com/docs/request-signatures and
// https://docs.snaptrade.com/docs/commercial-api-key):
//
//   - Every request carries `clientId` and a Unix `timestamp` (seconds) in
//     the query string, plus a `Signature` header.
//   - The signature is HMAC-SHA256 over a canonical JSON payload with
//     exactly three fields — `content` (the JSON body, or null when there
//     is no body), `path` (the request path exactly as sent, without the
//     query string), `query` (the raw query string exactly as sent,
//     without the leading `?`) — keys sorted alphabetically at every
//     level, no whitespace, UTF-8; the digest is Base64-encoded and the
//     HMAC key is the `consumerKey`.
//   - User-scoped calls also pass `userId` and `userSecret` as query
//     parameters (docs example: POST /symbols?...&userId=...&userSecret=...).
//   - Paths are the canonical root paths for a new direct integration
//     (`/snapTrade/registerUser`, `/accounts`, ...). `/api/v1` is the
//     legacy prefix the docs keep for existing integrations — if the API
//     ever rejects a root path, prefix the paths in this file with
//     `/api/v1` (and sign the prefixed path); never sign one path form
//     and send the other.
//
// Upserts need a database client. The sync takes a minimal `SyncDb`
// interface; the Supabase implementation lives in lib/supabase-db.ts
// (createSupabaseSyncDb), and scripts/sync-snaptrade.ts resolves each
// SnapTrade account to its Postgres accounts row first (ensureAccount),
// because holdings/transactions reference accounts(id), not the
// SnapTrade id.
//
// Security (see CLAUDE.md): credentials come from env vars only, are never
// logged, and never appear in code, tests or fixtures. Your Wealthsimple
// password never touches this code — you sign in once on SnapTrade's own
// connection screen, and SnapTrade hands back a userId/userSecret pair.

import { createHmac } from "node:crypto";
import { requireEnv, optionalEnv } from "./env.ts";
import type {
  HoldingSnapshotRow,
  TransactionRow,
  TransactionType,
} from "./schema.ts";

// ---------------------------------------------------------------------------
// Config — env vars only, never hardcoded.
// ---------------------------------------------------------------------------

export type SnapTradeConfig = {
  clientId: string;
  consumerKey: string;
  /** Null until a SnapTrade user is registered (see registerUser). */
  userId: string | null;
  /** Null until a SnapTrade user is registered; generated once. */
  userSecret: string | null;
  apiUrl: string;
};

export function loadSnapTradeConfig(): SnapTradeConfig {
  return {
    clientId: requireEnv("SNAPRADE_CLIENT_ID"),
    consumerKey: requireEnv("SNAPRADE_CONSUMER_KEY"),
    userId: optionalEnv("SNAPRADE_USER_ID", "") || null,
    userSecret: optionalEnv("SNAPRADE_USER_SECRET", "") || null,
    apiUrl: optionalEnv("SNAPRADE_API_URL", "https://api.snaptrade.com"),
  };
}

// ---------------------------------------------------------------------------
// Request signing — pure functions, per the SnapTrade docs.
// ---------------------------------------------------------------------------

/**
 * Serialize a value to canonical JSON: object keys sorted alphabetically
 * at every level, no whitespace. Arrays keep their order. This is the
 * exact serialization the SnapTrade signature is computed over
 * (docs: "Sort object keys alphabetically at every level. Remove
 * unnecessary whitespace. Encode the resulting string as UTF-8.").
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const out: Record<string, unknown> = {};
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record).sort()) {
    out[key] = canonicalize(record[key]);
  }
  return out;
}

/**
 * The SnapTrade request signature: HMAC-SHA256 (key = consumerKey) over
 * the canonical JSON of `{ content, path, query }`, Base64-encoded.
 * `content` is the parsed JSON request body, or null when the request
 * has no body. `path` excludes the query string; `query` is the raw
 * query string exactly as sent, excluding the leading `?`.
 */
export function computeSignature(
  consumerKey: string,
  content: unknown,
  path: string,
  query: string,
): string {
  const payload = canonicalJson({ content, path, query });
  return createHmac("sha256", consumerKey)
    .update(payload, "utf8")
    .digest("base64");
}

// ---------------------------------------------------------------------------
// Minimal SnapTrade API shapes (subset of the fields we use).
// ---------------------------------------------------------------------------

export type SnapTradeAccount = {
  id: string;
  name?: string;
  number?: string;
  institution_name?: string;
};

export type SnapTradePosition = {
  symbol: string;
  description?: string;
  units?: number;
  price?: number;
  market_value?: number;
  currency?: string;
};

export type SnapTradeTransaction = {
  id?: string;
  trade_date?: string;
  settlement_date?: string;
  type?: string;
  symbol?: string;
  units?: number;
  price?: number;
  amount?: number;
  currency?: string;
  description?: string;
};

/** What POST /snapTrade/registerUser returns; userSecret is generated once. */
export type SnapTradeUserCredentials = {
  userId: string;
  userSecret: string;
};

/** What POST /snapTrade/login returns: the Connection Portal URL. */
export type SnapTradeLoginResponse = {
  redirectURI: string;
};

/**
 * Optional Connection Portal options, sent as the POST /snapTrade/login
 * body (SnapTradeLoginUserRequestBody). Omit them entirely for the plain
 * portal; the body is then empty and the signature's content is null.
 * `connectionType` is "read" by default on SnapTrade's side; pass
 * "trade" only if the partner key has trading enabled.
 */
export type SnapTradeLoginOptions = {
  /** Brokerage slug (e.g. "WEALTHSIMPLE") to jump straight to it. */
  broker?: string;
  /** Redirect back to the partner site right after connecting. */
  immediateRedirect?: boolean;
  /** URL to send the user to after they connect. */
  customRedirect?: string;
  /** Authorization id of a broken connection to reconnect. */
  reconnect?: string;
  /** "read" (default) or "trade". */
  connectionType?: "read" | "trade";
};

// ---------------------------------------------------------------------------
// Client.
// ---------------------------------------------------------------------------

export type SnapTradeClientOptions = {
  /** Unix timestamp in seconds; defaults to the current time. Tests pin it. */
  now?: () => number;
};

export class SnapTradeClient {
  private config: SnapTradeConfig;
  private now: () => number;

  constructor(config: SnapTradeConfig, options: SnapTradeClientOptions = {}) {
    this.config = config;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
  }

  /** The user pair is required for every user-scoped call. */
  private requireUser(): SnapTradeUserCredentials {
    const { userId, userSecret } = this.config;
    if (!userId) {
      throw new Error(
        "Missing env var SNAPRADE_USER_ID — register a SnapTrade user " +
          "first (registerUser) and put the returned userId in .env.local.",
      );
    }
    if (!userSecret) {
      throw new Error(
        "Missing env var SNAPRADE_USER_SECRET — it is generated once by " +
          "registerUser; put the returned userSecret in .env.local.",
      );
    }
    return { userId, userSecret };
  }

  /**
   * Build the query string for a request: clientId + Unix timestamp,
   * plus userId/userSecret for user-scoped calls. The returned string is
   * used verbatim in the URL and in the signature — never re-sorted or
   * re-encoded afterwards (docs: "Do not sort, decode, re-encode, or
   * otherwise modify query parameters before signing.").
   */
  private buildQuery(userScoped: boolean): string {
    const params = new URLSearchParams({
      clientId: this.config.clientId,
      timestamp: String(this.now()),
    });
    if (userScoped) {
      const user = this.requireUser();
      params.set("userId", user.userId);
      params.set("userSecret", user.userSecret);
    }
    return params.toString();
  }

  /**
   * The `Signature` header for a request: HMAC-SHA256 over the canonical
   * JSON of `{ content, path, query }`, keyed by the consumer key.
   * `content` is the parsed JSON body, or null for a bodyless request
   * (GETs, and POSTs with no body — including an empty `{}` body).
   */
  private buildAuthHeaders(
    path: string,
    query: string,
    content: unknown,
  ): Record<string, string> {
    return {
      Signature: computeSignature(this.config.consumerKey, content, path, query),
    };
  }

  private async request<T>(
    method: string,
    path: string,
    options: { body?: unknown; userScoped?: boolean } = {},
  ): Promise<T> {
    const query = this.buildQuery(options.userScoped ?? false);
    const hasBody = options.body !== undefined;
    const payload = hasBody ? JSON.stringify(options.body) : "";
    const headers = this.buildAuthHeaders(
      path,
      query,
      hasBody ? options.body : null,
    );
    const res = await fetch(`${this.config.apiUrl}${path}?${query}`, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: hasBody ? payload : undefined,
    });
    if (!res.ok) {
      throw new Error(`SnapTrade ${method} ${path} failed: ${res.status}`);
    }
    return (await res.json()) as T;
  }

  /**
   * POST /snapTrade/registerUser — register one SnapTrade user under this
   * client id. `userId` is chosen by the app: any string, unique and
   * immutable for the user (docs recommend NOT using an email address).
   * The returned userSecret is generated once — store both values in
   * .env.local (SNAPRADE_USER_ID / SNAPRADE_USER_SECRET) right away.
   */
  async registerUser(userId: string): Promise<SnapTradeUserCredentials> {
    return this.request<SnapTradeUserCredentials>("POST", "/snapTrade/registerUser", {
      body: { userId },
    });
  }

  /**
   * POST /snapTrade/login — generate the Connection Portal redirect URI
   * for the registered user. userId/userSecret go in the query string
   * (current SDKs); the optional portal options go in the body. The
   * returned URL expires after 5 minutes — open it in a browser right
   * away and connect the brokerage there.
   */
  async getLoginRedirectUri(
    options: SnapTradeLoginOptions = {},
  ): Promise<SnapTradeLoginResponse> {
    const hasOptions = Object.keys(options).length > 0;
    return this.request<SnapTradeLoginResponse>("POST", "/snapTrade/login", {
      body: hasOptions ? options : undefined,
      userScoped: true,
    });
  }

  /** GET /accounts — all brokerage accounts linked to this user. */
  async listAccounts(): Promise<SnapTradeAccount[]> {
    return this.request<SnapTradeAccount[]>("GET", "/accounts", {
      userScoped: true,
    });
  }

  /** GET /accounts/{id}/positions — current holdings. */
  async getPositions(accountId: string): Promise<SnapTradePosition[]> {
    return this.request<SnapTradePosition[]>(
      "GET",
      `/accounts/${encodeURIComponent(accountId)}/positions`,
      { userScoped: true },
    );
  }

  /** GET /accounts/{id}/transactions — buys, sells, dividends, fees. */
  async getTransactions(
    accountId: string,
  ): Promise<SnapTradeTransaction[]> {
    return this.request<SnapTradeTransaction[]>(
      "GET",
      `/accounts/${encodeURIComponent(accountId)}/transactions`,
      { userScoped: true },
    );
  }
}

// ---------------------------------------------------------------------------
// Mapping — pure functions, fully implemented. SnapTrade rows in,
// schema rows out. These are unit-tested on Day 3 with the performance
// engine; the mapping itself has no maths beyond currency conversion.
// ---------------------------------------------------------------------------

export function toHoldingSnapshotRow(
  position: SnapTradePosition,
  accountId: string,
  snapshotDate: string,
  usdToCad: number,
): HoldingSnapshotRow {
  const currency = position.currency ?? "CAD";
  const value = position.market_value ?? 0;
  return {
    account_id: accountId,
    snapshot_date: snapshotDate,
    symbol: position.symbol,
    name: position.description ?? null,
    shares: position.units ?? null,
    price: position.price ?? null,
    value,
    currency,
    value_cad:
      currency === "CAD" ? value : round2(value * usdToCad),
    weight: null, // computed after all positions are known (Day 3)
    change_1y: null, // comes from benchmark/market data (Day 3)
  };
}

export function toTransactionRow(
  tx: SnapTradeTransaction,
  accountId: string,
  usdToCad: number,
): TransactionRow {
  const currency = tx.currency ?? "CAD";
  const amount = tx.amount ?? 0;
  return {
    account_id: accountId,
    snaptrade_transaction_id: tx.id ?? null,
    occurred_at: tx.trade_date ?? tx.settlement_date ?? "",
    type: mapTransactionType(tx.type),
    symbol: tx.symbol ?? null,
    shares: tx.units ?? null,
    amount,
    currency,
    amount_cad:
      currency === "CAD" ? amount : round2(amount * usdToCad),
    description: tx.description ?? null,
  };
}

function mapTransactionType(raw: string | undefined): TransactionType {
  switch ((raw ?? "").toUpperCase()) {
    case "BUY":
      return "BUY";
    case "SELL":
      return "SELL";
    case "DIVIDEND":
      return "DIVIDEND";
    case "CONTRIBUTION":
    case "DEPOSIT":
      return "CONTRIBUTION";
    case "WITHDRAWAL":
      return "WITHDRAWAL";
    case "FEE":
      return "FEE";
    default:
      return "OTHER";
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Sync orchestration — real logic. The database is injected as a minimal
// interface so the Supabase client plugs in later without changing this
// file's logic.
// ---------------------------------------------------------------------------

export type SyncDb = {
  upsert(table: string, rows: unknown[]): Promise<void>;
};

export async function syncAccount(
  client: SnapTradeClient,
  db: SyncDb,
  accountId: string,
  snapshotDate: string,
  usdToCad: number,
): Promise<{ holdings: number; transactions: number }> {
  const positions = await client.getPositions(accountId);
  const transactions = await client.getTransactions(accountId);

  const holdingRows = positions.map((p) =>
    toHoldingSnapshotRow(p, accountId, snapshotDate, usdToCad),
  );
  const transactionRows = transactions.map((t) =>
    toTransactionRow(t, accountId, usdToCad),
  );

  await db.upsert("holdings_snapshots", holdingRows);
  await db.upsert("transactions", transactionRows);

  return { holdings: holdingRows.length, transactions: transactionRows.length };
}
