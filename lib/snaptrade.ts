// SnapTrade sync — read-only brokerage sync (Wealthsimple TFSA).
//
// PERSONAL mode: the user connects his own Wealthsimple TFSA in the
// SnapTrade Dashboard and calls the API with his own Personal client ID
// + consumer key. The key IS the user — there is no separate SnapTrade
// user, no userId/userSecret pair, and no registerUser call.
//
//   - https://github.com/passiv/snaptrade-sdks/blob/HEAD/docs/personal-vs-commercial.md:
//     "Do not call registerSnapTradeUser for Personal API key
//     authentication"; "Personal client ID and consumer key... your app
//     should not create a separate SnapTrade user for them."
//   - https://github.com/passiv/snaptrade-sdks/blob/HEAD/docs/authentication-methods.md:
//     "Your Personal API key identifies your SnapTrade account directly.
//     Account data is fetched without userId or userSecret."
//
// Why this file is personal mode: the first version used the commercial
// flow (registerUser + user pair). With a Personal API key that call
// fails: POST /snapTrade/registerUser returns 400 — /snapTrade/registerUser
// declares authModes ["commercialApiKey"] only. Do NOT re-add
// registerUser or a user pair; a Personal key cannot have one.
//
// Auth (from the official SnapTrade docs,
// https://docs.snaptrade.com/docs/request-signatures):
//
//   - Every request carries `clientId` and a Unix `timestamp` (seconds)
//     in the query string, plus a `Signature` header.
//   - The signature is HMAC-SHA256 over a canonical JSON payload with
//     exactly three fields — `content` (the JSON body, or null when there
//     is no body), `path` (the request path exactly as sent, without the
//     query string), `query` (the raw query string exactly as sent,
//     without the leading `?`) — keys sorted alphabetically at every
//     level, no whitespace, UTF-8; the digest is Base64-encoded and the
//     HMAC key is the `consumerKey`.
//   - Paths are the canonical root paths for a new direct integration.
//     `/api/v1` is the legacy prefix the docs keep for existing
//     integrations — if the API ever rejects a root path, prefix the
//     paths in this file with `/api/v1` (and sign the prefixed path);
//     never sign one path form and send the other.
//
// Endpoints (all verified against the docs — see each method):
//   - GET /accounts/all — "List all user accounts". The old GET /accounts
//     is deprecated and returns HTTP 410 Gone for all customers that sign
//     up after December 1, 2026 (the user signed up Dec 2, 2026 — the
//     first real sync failed exactly this way). The response is an object
//     with a `results` list of ConnectionAccount entries, each carrying a
//     `kind` discriminator (investment, deposit, line_of_credit, annuity,
//     mortgage). Only `kind: "investment"` accounts are synced; the
//     user's TFSA is an investment account. Note the shape change vs the
//     old endpoint: entries have `display_name` and
//     `masked_account_number`, NOT `name` / `number` / `institution_name`
//     (there is only an `institution_id` UUID).
//   - GET /accounts/{id}/positions/all — "List all account positions".
//     The old GET /accounts/{id}/positions is 410 for post-cutoff
//     customers too (live-verified by a third-party PR against the real
//     API). Response is `{ results: [...] }` of AccountPosition entries.
//     Each position carries an `instrument` union (discriminated by
//     `instrument.kind`) — there is NO top-level `symbol`,
//     `description`, or `market_value` any more. Symbol/description come
//     from `instrument.symbol` / `instrument.description`, and value is
//     computed as units × price. `/positions/all` also returns options,
//     futures, CFDs and cash positions, which the old endpoint never did
//     — those are filtered out in toHoldingSnapshotRow (see below).
//   - GET /accounts/{id}/transactions — "List account transactions".
//     This endpoint is real and current: it replaces the deprecated
//     /accounts/{id}/activities endpoint. Response is a page object with
//     a `data` list (NOT `results`) of Activity entries, most recent
//     first, plus `pagination`. Activity fields differ from the old
//     UniversalActivity shape: `transaction_id` (not `id`), a single
//     `date` (not `trade_date` / `settlement_date`), `instrument.symbol`
//     (not a top-level `symbol`), and currency comes from
//     `priced_in.code` (not a top-level `currency`).
//
// The 410 (not a 401) on the first real sync is evidence the `Signature`
// header is accepted for the Personal key: the request got far enough
// for SnapTrade to apply the per-customer deprecation rule.
//
// Open question (first real call settles it): a third-party README
// claims personal mode uses `PersonalSignature` / `PartnerSignature`
// headers instead of `Signature`. The official request-signatures page
// says the `Signature` header applies to BOTH Commercial and Personal
// API key auth, so this file keeps `Signature`.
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
// connection screen, and the Personal key reads the accounts linked
// there.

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
  apiUrl: string;
};

export function loadSnapTradeConfig(): SnapTradeConfig {
  return {
    clientId: requireEnv("SNAPRADE_CLIENT_ID"),
    consumerKey: requireEnv("SNAPRADE_CONSUMER_KEY"),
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
// All shapes below are the CURRENT ones, verified against the official
// docs (see the header comment for citations). JSON wire names are
// snake_case, matching the API responses.
// ---------------------------------------------------------------------------

/**
 * One entry of GET /accounts/all `results` — a ConnectionAccount.
 * (docs: snaptrade-sdks C# model ConnectionAccount — "Use `kind` to
 * determine which schema is present. `investment`, `deposit`,
 * `line_of_credit`, `annuity`, and `mortgage` are implemented today.")
 * There is no `institution_name` on this shape — only `institution_id`.
 */
export type SnapTradeAccount = {
  kind: string;
  id: string;
  connection_id?: string;
  display_name?: string;
  masked_account_number?: string;
  institution_id?: string;
  raw_type?: string;
  cash_or_margin?: string;
};

/** GET /accounts/all response: an object with a `results` list. */
export type SnapTradeAccountListResponse = {
  results: SnapTradeAccount[];
};

/**
 * Instrument metadata for a V2 position (docs: C# model Instrument).
 * `kind` discriminates the schema: stock, preferred_stock, adr, etf,
 * mutualfund, cef, crypto, bond, other are securities; option, future,
 * future_option, cfd are derivatives. `exchange` is a plain MIC string.
 */
export type SnapTradeInstrument = {
  kind: string;
  id?: string;
  symbol: string;
  raw_symbol?: string;
  description?: string;
  currency?: string;
  exchange?: string;
};

/**
 * One entry of GET /accounts/{id}/positions/all `results` — an
 * AccountPosition (docs: C# model AccountPosition). There is no
 * top-level symbol, description, or market_value: the symbol lives in
 * `instrument.symbol` and value is units × price.
 */
export type SnapTradePosition = {
  instrument?: SnapTradeInstrument | null;
  units?: number | null;
  price?: number | null;
  cost_basis?: number | null;
  currency?: string;
  cash_equivalent?: boolean;
};

/** GET /accounts/{id}/positions/all response: `{ results: [...] }`. */
export type SnapTradePositionsResponse = {
  results: SnapTradePosition[];
};

/**
 * One entry of GET /accounts/{id}/transactions `data` — an Activity
 * (docs: C# model Activity). Field names differ from the old
 * UniversalActivity shape: `transaction_id` (not `id`), a single `date`
 * (not `trade_date` / `settlement_date`), `instrument.symbol`, and
 * currency from `priced_in.code`.
 */
export type SnapTradeTransaction = {
  transaction_id?: string;
  type?: string;
  date?: string;
  description?: string;
  instrument?: SnapTradeInstrument | null;
  priced_in?: { kind?: string; code?: string } | null;
  amount?: number;
  price?: number | null;
  units?: number;
  fee?: number;
  fx_rate?: number | null;
};

/**
 * GET /accounts/{id}/transactions response: a page object. Note the
 * list lives under `data`, NOT `results`. Only the first page (default
 * max 1000 transactions) is synced — far more than this account holds.
 */
export type SnapTradeTransactionsResponse = {
  data: SnapTradeTransaction[];
  pagination?: unknown;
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
// Client — Personal mode: no user pair anywhere.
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

  /**
   * Build the query string for a request: clientId + Unix timestamp
   * only. Personal mode has no userId/userSecret — the Personal key
   * identifies the SnapTrade account directly. The returned string is
   * used verbatim in the URL and in the signature — never re-sorted or
   * re-encoded afterwards (docs: "Do not sort, decode, re-encode, or
   * otherwise modify query parameters before signing.").
   */
  private buildQuery(): string {
    const params = new URLSearchParams({
      clientId: this.config.clientId,
      timestamp: String(this.now()),
    });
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
    options: { body?: unknown } = {},
  ): Promise<T> {
    const query = this.buildQuery();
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
   * POST /snapTrade/login — generate the Connection Portal redirect URI
   * for the Personal key owner. The portal opens for the key owner's
   * own brokerage connections (the Wealthsimple link made in the
   * SnapTrade Dashboard already belongs to this key, so the portal is
   * only needed if the account is not connected yet). The optional
   * portal options go in the body. The returned URL expires after
   * 5 minutes — open it in a browser right away and connect the
   * brokerage there.
   */
  async getLoginRedirectUri(
    options: SnapTradeLoginOptions = {},
  ): Promise<SnapTradeLoginResponse> {
    const hasOptions = Object.keys(options).length > 0;
    return this.request<SnapTradeLoginResponse>("POST", "/snapTrade/login", {
      body: hasOptions ? options : undefined,
    });
  }

  /**
   * GET /accounts/all — all accounts linked to this Personal key.
   * (docs: "List all user accounts" — the replacement for deprecated
   * GET /accounts, which 410s for customers signed up after Dec 1,
   * 2026.) Returns only `kind: "investment"` accounts: deposit, line
   * of credit, annuity and mortgage accounts are not holdings accounts
   * and the sync has nothing to do with them. Throws if `results` is
   * missing or not an array, so a schema change fails loudly instead of
   * syncing nothing.
   */
  async listAccounts(): Promise<SnapTradeAccount[]> {
    const body = await this.request<SnapTradeAccountListResponse>(
      "GET",
      "/accounts/all",
    );
    if (!body || !Array.isArray(body.results)) {
      throw new Error(
        "SnapTrade GET /accounts/all returned no `results` array — " +
          "the response shape may have changed.",
      );
    }
    return body.results.filter((a) => a.kind === "investment");
  }

  /**
   * GET /accounts/{id}/positions/all — current holdings.
   * (docs: "List all account positions" — the replacement for deprecated
   * GET /accounts/{id}/positions, 410 for post-cutoff customers.)
   * Throws if `results` is missing or not an array.
   */
  async getPositions(accountId: string): Promise<SnapTradePosition[]> {
    const body = await this.request<SnapTradePositionsResponse>(
      "GET",
      `/accounts/${encodeURIComponent(accountId)}/positions/all`,
    );
    if (!body || !Array.isArray(body.results)) {
      throw new Error(
        `SnapTrade GET /accounts/${accountId}/positions/all returned ` +
          "no `results` array — the response shape may have changed.",
      );
    }
    return body.results;
  }

  /**
   * GET /accounts/{id}/transactions — buys, sells, dividends, fees.
   * (docs: "List account transactions" — the current endpoint, replacing
   * deprecated GET /accounts/{id}/activities. The list lives under
   * `data`, most recent first.) Throws if `data` is missing or not an
   * array.
   */
  async getTransactions(
    accountId: string,
  ): Promise<SnapTradeTransaction[]> {
    const body = await this.request<SnapTradeTransactionsResponse>(
      "GET",
      `/accounts/${encodeURIComponent(accountId)}/transactions`,
    );
    if (!body || !Array.isArray(body.data)) {
      throw new Error(
        `SnapTrade GET /accounts/${accountId}/transactions returned ` +
          "no `data` array — the response shape may have changed.",
      );
    }
    return body.data;
  }
}

// ---------------------------------------------------------------------------
// Mapping — pure functions, fully implemented. SnapTrade rows in,
// schema rows out. These are unit-tested on Day 3 with the performance
// engine; the mapping itself has no maths beyond currency conversion.
// ---------------------------------------------------------------------------

/**
 * Instrument kinds `/positions/all` returns that the holdings pipeline
 * cannot model: derivatives carry OCC-style symbols and per-contract
 * units, and cash positions are cash, not holdings. A denylist (not an
 * allowlist) so equity-like kinds SnapTrade adds later are not silently
 * dropped. (Same reasoning as the live-verified third-party fix.)
 */
const UNSUPPORTED_INSTRUMENT_KINDS = new Set([
  "option",
  "future",
  "future_option",
  "cfd",
  "cash",
]);

/**
 * Map one /positions/all entry to a holdings snapshot row. Returns null
 * for entries that are not mappable security holdings — a missing
 * instrument/symbol, a cash-equivalent (cash) position, or a derivative
 * — and syncAccount drops those. Value is units × price: the new
 * AccountPosition shape carries no market_value field.
 */
export function toHoldingSnapshotRow(
  position: SnapTradePosition,
  accountId: string,
  snapshotDate: string,
  usdToCad: number,
): HoldingSnapshotRow | null {
  const instrument = position.instrument;
  if (!instrument || !instrument.symbol) return null;
  if (position.cash_equivalent === true) return null;
  if (UNSUPPORTED_INSTRUMENT_KINDS.has(instrument.kind)) return null;
  const currency =
    position.currency ?? instrument.currency ?? "CAD";
  const units = position.units ?? 0;
  const price = position.price ?? 0;
  const value = round2(units * price);
  return {
    account_id: accountId,
    snapshot_date: snapshotDate,
    symbol: instrument.symbol,
    name: instrument.description ?? null,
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
  // Currency is the ISO-4217 code of what the amount is priced in
  // (`priced_in.code`); a security-priced transaction has no code, so
  // CAD is the fallback, matching the old mapping's default.
  const currency = tx.priced_in?.code ?? "CAD";
  const amount = tx.amount ?? 0;
  return {
    account_id: accountId,
    snaptrade_transaction_id: tx.transaction_id ?? null,
    occurred_at: tx.date ?? "",
    type: mapTransactionType(tx.type),
    symbol: tx.instrument?.symbol ?? null,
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
    case "BUY_TO_OPEN":
    case "BUY_TO_CLOSE":
      return "BUY";
    case "SELL":
    case "SELL_TO_OPEN":
    case "SELL_TO_CLOSE":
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
  snaptradeAccountId: string,
  postgresAccountId: string,
  snapshotDate: string,
  usdToCad: number,
): Promise<{ holdings: number; transactions: number }> {
  // The two ids are different things and must not be conflated:
  // SnapTrade's account id goes in the API URLs, the Postgres uuid goes
  // in the rows. (An earlier version passed the Postgres uuid to both
  // and would have 404'd on the positions call.)
  const positions = await client.getPositions(snaptradeAccountId);
  const transactions = await client.getTransactions(snaptradeAccountId);

  const holdingRows: HoldingSnapshotRow[] = [];
  for (const p of positions) {
    const row = toHoldingSnapshotRow(
      p,
      postgresAccountId,
      snapshotDate,
      usdToCad,
    );
    if (row !== null) holdingRows.push(row);
  }
  const transactionRows = transactions.map((t) =>
    toTransactionRow(t, postgresAccountId, usdToCad),
  );

  await db.upsert("holdings_snapshots", holdingRows);
  await db.upsert("transactions", transactionRows);

  return { holdings: holdingRows.length, transactions: transactionRows.length };
}
