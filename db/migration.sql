-- Trade Lens: brings a database made with an earlier db/schema.sql up to date, in place, keeping every row: the
-- instrument table's newer columns and constraints. db/schema.sql has the tables as a new database gets them;
-- CREATE TABLE IF NOT EXISTS there leaves existing tables alone, so their changes are made here. The indexes and the
-- updated_at trigger on the new columns come from schema.sql, which defines the trigger's function.
--
-- Run in the Supabase SQL editor, before db/schema.sql (which then adds any new tables, grants and policies), then
-- db/supabase-anon.sql. Re-runnable; on an up-to-date database it changes nothing.

BEGIN;

-- Idempotent additions also upgrade an existing Trade Lens database without dropping catalogue rows.
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS exchange_mic TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS asset_class TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS subtype TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS issuer TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS website TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS figi TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS composite_figi TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS cusip TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS sedol TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS lei TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS trading_currency TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS base_currency TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS quote_currency TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS listing_country TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS timezone TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS trading_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS is_tradable BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS underlying_instrument_id BIGINT REFERENCES trade_lens.instrument (id) ON DELETE SET NULL;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS maturity_date DATE;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS first_notice_date DATE;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS last_trade_date DATE;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS strike_price NUMERIC(30, 10);
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS option_right TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS exercise_style TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS settlement_type TEXT;
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS contract_multiplier NUMERIC(30, 10);
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS contract_size NUMERIC(30, 10);
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS tick_size NUMERIC(30, 10);
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS lot_size NUMERIC(30, 10);
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS coupon_rate NUMERIC(12, 8);
ALTER TABLE trade_lens.instrument ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Widen symbol capacity for longer venue/provider tickers on databases created from the earlier schema.
ALTER TABLE trade_lens.instrument DROP CONSTRAINT IF EXISTS instrument_symbol_check;
ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_symbol_check
    CHECK (symbol = upper(symbol) AND length(symbol) BETWEEN 1 AND 40);
-- This CHECK names two columns, so Postgres called it instrument_check, in the earlier schema as in this one.
ALTER TABLE trade_lens.instrument DROP CONSTRAINT IF EXISTS instrument_symbol_alt_check; -- an earlier migration.sql's
ALTER TABLE trade_lens.instrument DROP CONSTRAINT IF EXISTS instrument_check;
ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_check
    CHECK (symbol_alt = upper(symbol_alt) AND length(symbol_alt) BETWEEN 1 AND 40 AND symbol_alt <> symbol);

-- A single security can have multiple listings, and vendor tickers are not globally unique.
-- Keep ISIN and alternate symbols searchable, but do not force them to be unique across listings.
ALTER TABLE trade_lens.instrument DROP CONSTRAINT IF EXISTS instrument_symbol_alt_key;
ALTER TABLE trade_lens.instrument DROP CONSTRAINT IF EXISTS instrument_isin_key;

-- Replace the original narrow kind constraint, allowing additional exchange-traded product wrappers.
ALTER TABLE trade_lens.instrument DROP CONSTRAINT IF EXISTS instrument_kind_check;
ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_kind_check CHECK (kind IN (
    'stock', 'index', 'etf', 'fund', 'bond', 'currency', 'crypto', 'commodity', 'future', 'option',
    'warrant', 'right', 'certificate', 'depositary_receipt', 'structured_product', 'spread_bet'
));

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_asset_class_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_asset_class_check CHECK (
            asset_class IN ('equity', 'fixed_income', 'foreign_exchange', 'digital_asset',
                'commodity', 'derivative', 'index', 'multi_asset', 'volatility', 'other'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_trading_status_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_trading_status_check CHECK (
            trading_status IN ('active', 'inactive', 'suspended', 'delisted', 'expired', 'prelaunch', 'unknown'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_option_right_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_option_right_check CHECK (
            option_right IN ('call', 'put'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_exercise_style_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_exercise_style_check CHECK (
            exercise_style IN ('american', 'european', 'bermudan', 'asian', 'other'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_settlement_type_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_settlement_type_check CHECK (
            settlement_type IN ('cash', 'physical', 'crypto', 'net_cash', 'other'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_exchange_mic_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_exchange_mic_check CHECK (
            exchange_mic ~ '^[A-Z0-9]{4}$');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_trading_currency_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_trading_currency_check CHECK (
            trading_currency ~ '^[A-Z]{3}$');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_base_currency_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_base_currency_check CHECK (
            base_currency ~ '^[A-Z]{3}$');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_quote_currency_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_quote_currency_check CHECK (
            quote_currency ~ '^[A-Z]{3}$');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_listing_country_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_listing_country_check CHECK (
            listing_country ~ '^[A-Z]{2}$');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_strike_price_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_strike_price_check CHECK (
            strike_price IS NULL OR strike_price >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_contract_multiplier_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_contract_multiplier_check CHECK (
            contract_multiplier IS NULL OR contract_multiplier > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_contract_size_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_contract_size_check CHECK (
            contract_size IS NULL OR contract_size > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_tick_size_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_tick_size_check CHECK (
            tick_size IS NULL OR tick_size > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_lot_size_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_lot_size_check CHECK (
            lot_size IS NULL OR lot_size > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_coupon_rate_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_coupon_rate_check CHECK (
            coupon_rate IS NULL OR coupon_rate >= 0);
    END IF;
END $$;

COMMIT;

-- Have the REST API pick up the tables now, not on its next restart.
NOTIFY pgrst, 'reload schema';
