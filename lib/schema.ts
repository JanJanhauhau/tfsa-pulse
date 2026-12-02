// Row types for the TFSA Pulse Postgres schema.
// These mirror supabase/migrations/0001_init.sql exactly — if the migration
// changes, these change with it, and the seed/sync scripts fail to compile
// until they match again.
//
// All money is stored as numbers in the scripts (numeric in Postgres).
// Amounts on transactions are signed by type: contributions and dividends
// are positive, withdrawals and fees negative.

export type AccountRow = {
  snaptrade_account_id: string | null;
  provider: string;
  nickname: string;
  currency: string;
  contribution_room_total: number | null;
  is_demo: boolean;
};

export type HoldingSnapshotRow = {
  account_id: string;
  snapshot_date: string; // YYYY-MM-DD
  symbol: string;
  name: string | null;
  shares: number | null;
  price: number | null;
  value: number;
  currency: string;
  value_cad: number;
  weight: number | null; // percent of portfolio, 0-100
  change_1y: number | null; // percent
};

export type TransactionType =
  | "BUY"
  | "SELL"
  | "DIVIDEND"
  | "CONTRIBUTION"
  | "WITHDRAWAL"
  | "FEE"
  | "OTHER";

export type TransactionRow = {
  account_id: string;
  snaptrade_transaction_id: string | null;
  occurred_at: string; // ISO timestamp
  type: TransactionType;
  symbol: string | null;
  shares: number | null;
  amount: number;
  currency: string;
  amount_cad: number | null;
  description: string | null;
};

export type BenchmarkRow = {
  symbol: string;
  name: string | null;
  price_date: string; // YYYY-MM-DD
  close: number;
  currency: string;
};

export type FxRateRow = {
  base_currency: string;
  quote_currency: string;
  rate_date: string; // YYYY-MM-DD
  rate: number;
  source: string;
};
