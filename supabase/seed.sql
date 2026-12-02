-- TFSA Pulse demo seed — FAKE data only (see scripts/seed-demo.ts).
-- Apply after supabase/migrations/0001_init.sql, once the project exists.

insert into accounts (id, snaptrade_account_id, provider, nickname, currency, contribution_room_total, is_demo) values ('00000000-0000-4000-8000-000000000001', NULL, 'demo', 'Demo TFSA', 'CAD', 95000, true) on conflict (id) do nothing;

insert into holdings_snapshots (account_id, snapshot_date, symbol, name, shares, price, value, currency, value_cad, weight, change_1y) values ('00000000-0000-4000-8000-000000000001', '2026-12-01', 'XEQT', 'iShares Core Equity ETF', NULL, NULL, 7368.22, 'CAD', 7368.22, 40, 8.2) on conflict (account_id, snapshot_date, symbol) do nothing;
insert into holdings_snapshots (account_id, snapshot_date, symbol, name, shares, price, value, currency, value_cad, weight, change_1y) values ('00000000-0000-4000-8000-000000000001', '2026-12-01', 'NVDA', 'NVIDIA Corp.', NULL, NULL, 4605.14, 'CAD', 4605.14, 25, 21.5) on conflict (account_id, snapshot_date, symbol) do nothing;
insert into holdings_snapshots (account_id, snapshot_date, symbol, name, shares, price, value, currency, value_cad, weight, change_1y) values ('00000000-0000-4000-8000-000000000001', '2026-12-01', 'MSFT', 'Microsoft Corp.', NULL, NULL, 3684.11, 'CAD', 3684.11, 20, 12.8) on conflict (account_id, snapshot_date, symbol) do nothing;
insert into holdings_snapshots (account_id, snapshot_date, symbol, name, shares, price, value, currency, value_cad, weight, change_1y) values ('00000000-0000-4000-8000-000000000001', '2026-12-01', 'QQC', 'Invesco NASDAQ 100 ETF', NULL, NULL, 2763.08, 'CAD', 2763.08, 15, 14.3) on conflict (account_id, snapshot_date, symbol) do nothing;

insert into transactions (account_id, snaptrade_transaction_id, occurred_at, type, symbol, shares, amount, currency, amount_cad, description) values ('00000000-0000-4000-8000-000000000001', NULL, '2026-01-15T12:00:00Z', 'CONTRIBUTION', NULL, NULL, 5000, 'CAD', 5000, 'Demo contribution') on conflict (snaptrade_transaction_id) do nothing;
insert into transactions (account_id, snaptrade_transaction_id, occurred_at, type, symbol, shares, amount, currency, amount_cad, description) values ('00000000-0000-4000-8000-000000000001', NULL, '2026-03-15T12:00:00Z', 'CONTRIBUTION', NULL, NULL, 5000, 'CAD', 5000, 'Demo contribution') on conflict (snaptrade_transaction_id) do nothing;
insert into transactions (account_id, snaptrade_transaction_id, occurred_at, type, symbol, shares, amount, currency, amount_cad, description) values ('00000000-0000-4000-8000-000000000001', NULL, '2026-06-15T12:00:00Z', 'CONTRIBUTION', NULL, NULL, 5000, 'CAD', 5000, 'Demo contribution') on conflict (snaptrade_transaction_id) do nothing;
insert into transactions (account_id, snaptrade_transaction_id, occurred_at, type, symbol, shares, amount, currency, amount_cad, description) values ('00000000-0000-4000-8000-000000000001', NULL, '2026-03-31T12:00:00Z', 'DIVIDEND', NULL, NULL, 156.2, 'CAD', 156.2, 'Demo dividend') on conflict (snaptrade_transaction_id) do nothing;
insert into transactions (account_id, snaptrade_transaction_id, occurred_at, type, symbol, shares, amount, currency, amount_cad, description) values ('00000000-0000-4000-8000-000000000001', NULL, '2026-06-30T12:00:00Z', 'DIVIDEND', NULL, NULL, 156.2, 'CAD', 156.2, 'Demo dividend') on conflict (snaptrade_transaction_id) do nothing;

insert into benchmarks (symbol, name, price_date, close, currency) values ('XEQT', 'iShares Core Equity ETF', '2026-01-31', 100.9, 'CAD') on conflict (symbol, price_date) do nothing;
insert into benchmarks (symbol, name, price_date, close, currency) values ('XEQT', 'iShares Core Equity ETF', '2026-02-28', 100.3955, 'CAD') on conflict (symbol, price_date) do nothing;
insert into benchmarks (symbol, name, price_date, close, currency) values ('XEQT', 'iShares Core Equity ETF', '2026-03-31', 101.801, 'CAD') on conflict (symbol, price_date) do nothing;
insert into benchmarks (symbol, name, price_date, close, currency) values ('XEQT', 'iShares Core Equity ETF', '2026-04-30', 102.9208, 'CAD') on conflict (symbol, price_date) do nothing;
insert into benchmarks (symbol, name, price_date, close, currency) values ('XEQT', 'iShares Core Equity ETF', '2026-05-31', 103.7442, 'CAD') on conflict (symbol, price_date) do nothing;
insert into benchmarks (symbol, name, price_date, close, currency) values ('XEQT', 'iShares Core Equity ETF', '2026-06-30', 104.9891, 'CAD') on conflict (symbol, price_date) do nothing;

insert into fx_rates (base_currency, quote_currency, rate_date, rate, source) values ('USD', 'CAD', '2026-12-01', 1.426, 'demo') on conflict (base_currency, quote_currency, rate_date) do nothing;
