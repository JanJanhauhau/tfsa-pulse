-- TFSA Pulse — Day 2 data layer
-- Migration 0001: initial schema
--
-- Apply with the Supabase SQL editor or the Supabase CLI once the project
-- exists (Day 1 item still open). Plain Postgres, no extensions needed
-- (gen_random_uuid() is built into Postgres 13+).
--
-- Tables:
--   accounts            one row per TFSA account (real or demo)
--   holdings_snapshots  one row per holding per snapshot date
--   transactions        buys, sells, dividends, contributions, withdrawals, fees
--   benchmarks          daily closes per benchmark symbol (XEQT, TSX 60, S&P 500)
--   fx_rates            daily FX rates (USD/CAD from Bank of Canada)

-- ---------------------------------------------------------------------------
-- accounts
-- ---------------------------------------------------------------------------
create table accounts (
  id uuid primary key default gen_random_uuid(),
  -- Brokerage-side identifier from SnapTrade; null for the demo account.
  snaptrade_account_id text unique,
  provider text not null default 'wealthsimple',
  nickname text not null default 'TFSA',
  currency char(3) not null default 'CAD',
  -- Total TFSA contribution room (lifetime), entered by hand; CRA has no API.
  contribution_room_total numeric(14, 2),
  -- True for the public demo account; real accounts are never demo.
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table accounts is 'One row per TFSA account, real or demo. Demo data only until a real account is linked via SnapTrade.';
comment on column accounts.snaptrade_account_id is 'SnapTrade account id; null for the demo account. Never store brokerage passwords here.';

-- Keep updated_at honest.
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger accounts_set_updated_at
  before update on accounts
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- holdings_snapshots
-- ---------------------------------------------------------------------------
create table holdings_snapshots (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts (id) on delete cascade,
  snapshot_date date not null,
  symbol text not null,
  name text,
  -- Null when the holding is recorded by value/weight only (demo rows).
  shares numeric(18, 6),
  -- Per-share price in the holding's own currency; null when unknown.
  price numeric(18, 6),
  value numeric(14, 2) not null,
  currency char(3) not null default 'CAD',
  -- Value converted to CAD at the fx_rates rate for snapshot_date.
  value_cad numeric(14, 2) not null,
  -- Percent of the portfolio at this snapshot (0-100).
  weight numeric(6, 3),
  -- 1-year return in percent, when known.
  change_1y numeric(8, 4),
  created_at timestamptz not null default now(),
  unique (account_id, snapshot_date, symbol)
);

comment on table holdings_snapshots is 'One row per holding per snapshot date. A snapshot is a point in time, so rows are never updated — a new snapshot inserts new rows.';

create index holdings_snapshots_account_date_idx
  on holdings_snapshots (account_id, snapshot_date);

-- ---------------------------------------------------------------------------
-- transactions
-- ---------------------------------------------------------------------------
create table transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts (id) on delete cascade,
  -- Brokerage-side id from SnapTrade; null for demo/hand-entered rows.
  snaptrade_transaction_id text unique,
  occurred_at timestamptz not null,
  type text not null check (type in (
    'BUY', 'SELL', 'DIVIDEND', 'CONTRIBUTION', 'WITHDRAWAL', 'FEE', 'OTHER'
  )),
  symbol text,
  shares numeric(18, 6),
  amount numeric(14, 2) not null,
  currency char(3) not null default 'CAD',
  -- Amount converted to CAD at the fx_rates rate for the transaction date.
  amount_cad numeric(14, 2),
  description text,
  created_at timestamptz not null default now()
);

comment on table transactions is 'Every money movement: buys, sells, dividends, contributions, withdrawals, fees. Amounts are signed by type: contributions and dividends are positive, withdrawals and fees negative.';

create index transactions_account_date_idx
  on transactions (account_id, occurred_at);

-- ---------------------------------------------------------------------------
-- benchmarks
-- ---------------------------------------------------------------------------
create table benchmarks (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  name text,
  price_date date not null,
  close numeric(18, 6) not null,
  currency char(3) not null default 'CAD',
  created_at timestamptz not null default now(),
  unique (symbol, price_date)
);

comment on table benchmarks is 'Daily closes per benchmark symbol (XEQT, S&P/TSX 60, S&P 500 in CAD). Used for the time-weighted return comparison on Day 3.';

create index benchmarks_symbol_date_idx
  on benchmarks (symbol, price_date);

-- ---------------------------------------------------------------------------
-- fx_rates
-- ---------------------------------------------------------------------------
create table fx_rates (
  id uuid primary key default gen_random_uuid(),
  base_currency char(3) not null,
  quote_currency char(3) not null,
  rate_date date not null,
  rate numeric(12, 6) not null,
  source text not null default 'Bank of Canada',
  created_at timestamptz not null default now(),
  unique (base_currency, quote_currency, rate_date)
);

comment on table fx_rates is 'Daily FX rates, e.g. USD -> CAD from the Bank of Canada. Used to convert USD holdings and transactions to CAD.';

create index fx_rates_pair_date_idx
  on fx_rates (base_currency, quote_currency, rate_date);
