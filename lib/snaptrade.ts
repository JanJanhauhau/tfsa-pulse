// SnapTrade sync — SKELETON (Day 2).
// This file is the shape of the sync job: config from env vars, client
// setup, fetch holdings/transactions, map them to the schema rows, upsert.
// It does NOT connect to anything yet:
//
//   - The request signature (SnapTrade auth) is NOT implemented —
//     buildAuthHeaders() throws until it is filled in from the SnapTrade
//     docs (https://docs.snaptrade.com). No request can leave the laptop
//     before then, so no real connection is possible from this code.
//   - Upserts need a database client. The sync takes a minimal `SyncDb`
//     interface so the real Supabase client plugs in later (Day 6 / when
//     the Supabase project exists) without changing this file's logic.
//
// Security (see CLAUDE.md): credentials come from env vars only, are never
// logged, and never appear in code, tests or fixtures. Your Wealthsimple
// password never touches this code — you sign in once on SnapTrade's own
// connection screen, and SnapTrade hands back a userId/userSecret pair.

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
  userId: string;
  userSecret: string;
  apiUrl: string;
};

export function loadSnapTradeConfig(): SnapTradeConfig {
  return {
    clientId: requireEnv("SNAPRADE_CLIENT_ID"),
    consumerKey: requireEnv("SNAPRADE_CONSUMER_KEY"),
    userId: requireEnv("SNAPRADE_USER_ID"),
    userSecret: requireEnv("SNAPRADE_USER_SECRET"),
    apiUrl: optionalEnv("SNAPRADE_API_URL", "https://api.snaptrade.com"),
  };
}

// ---------------------------------------------------------------------------
// Minimal SnapTrade API shapes (subset of the fields we use).
// Endpoint paths are the SnapTrade v1 paths — verify them against
// https://docs.snaptrade.com when wiring the client up.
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

// ---------------------------------------------------------------------------
// Client — skeleton. request() cannot run until auth is implemented.
// ---------------------------------------------------------------------------

export class SnapTradeNotWiredError extends Error {}

export class SnapTradeClient {
  private config: SnapTradeConfig;

  constructor(config: SnapTradeConfig) {
    this.config = config;
  }

  /**
   * SnapTrade authenticates with `clientId`, `timestamp` and `Signature`
   * headers; the signature is an HMAC over the request, keyed by the
   * consumer key. The exact canonical string is defined by SnapTrade —
   * implement it from https://docs.snaptrade.com, do not guess it.
   * Until this returns real headers, no request is sent.
   */
  private buildAuthHeaders(
    _method: string,
    _path: string,
    _body: string,
  ): Record<string, string> {
    void this.config;
    throw new SnapTradeNotWiredError(
      "SnapTrade auth is not implemented yet (Day 2 skeleton). " +
        "Fill in buildAuthHeaders() from the SnapTrade docs, then the " +
        "client below can send requests. No network call has been made.",
    );
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const payload = body === undefined ? "" : JSON.stringify(body);
    const headers = this.buildAuthHeaders(method, path, payload);
    const res = await fetch(`${this.config.apiUrl}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : payload,
    });
    if (!res.ok) {
      throw new Error(`SnapTrade ${method} ${path} failed: ${res.status}`);
    }
    return (await res.json()) as T;
  }

  /** GET /api/v1/accounts — all brokerage accounts linked to this user. */
  async listAccounts(): Promise<SnapTradeAccount[]> {
    const query = new URLSearchParams({
      userId: this.config.userId,
      userSecret: this.config.userSecret,
    });
    return this.request<SnapTradeAccount[]>(
      "GET",
      `/api/v1/accounts?${query.toString()}`,
    );
  }

  /** GET /api/v1/accounts/{id}/positions — current holdings. */
  async getPositions(accountId: string): Promise<SnapTradePosition[]> {
    return this.request<SnapTradePosition[]>(
      "GET",
      `/api/v1/accounts/${encodeURIComponent(accountId)}/positions`,
    );
  }

  /** GET /api/v1/accounts/{id}/transactions — buys, sells, dividends, fees. */
  async getTransactions(
    accountId: string,
  ): Promise<SnapTradeTransaction[]> {
    return this.request<SnapTradeTransaction[]>(
      "GET",
      `/api/v1/accounts/${encodeURIComponent(accountId)}/transactions`,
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
// Sync orchestration — real logic, blocked only by the unwired client.
// The database is injected as a minimal interface so the Supabase client
// plugs in later without changing this file.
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
