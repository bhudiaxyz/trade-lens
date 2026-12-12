-- Trade Lens: a shared catalogue of instruments (stocks, indices, funds, ...), each user's profile (their name) and
-- preferences (theme, chart defaults), and their named watchlists of instruments. Supabase (PostgreSQL) only.
--
-- instrument is shared reference data with no owner: every signed-in user reads all of it and may add instruments
-- that are missing, but only the service role (SQL editor, data imports) corrects or deletes them.
-- user_profile, user_preference, watchlist and watchlist_item belong to the signed-in user (auth.uid()), and
-- row-level security limits reads and writes to their own rows. The browser ships the public anon key, so these
-- grants and policies are the only thing between it and the data: here anon gets nothing (db/supabase-anon.sql then
-- opens instrument, and only instrument, to reads).
--
-- Run in the Supabase SQL editor. Re-runnable. Then add trade_lens under Project Settings > Data API >
-- Exposed schemas, or the REST API answers 406.
--
-- A user follows an instrument by putting it in a watchlist; removing it deletes only the watchlist_item row.
-- Deleting a watchlist, or (service role) an instrument, cascades to its items. Deleting an account removes its
-- profile, and with it the preferences and watchlists.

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
ALTER TABLE trade_lens.instrument DROP CONSTRAINT IF EXISTS instrument_symbol_alt_check;
ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_symbol_alt_check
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
            asset_class IS NULL OR asset_class IN ('equity', 'fixed_income', 'foreign_exchange', 'digital_asset',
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
            option_right IS NULL OR option_right IN ('call', 'put'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_exercise_style_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_exercise_style_check CHECK (
            exercise_style IS NULL OR exercise_style IN ('american', 'european', 'bermudan', 'asian', 'other'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_settlement_type_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_settlement_type_check CHECK (
            settlement_type IS NULL OR settlement_type IN ('cash', 'physical', 'crypto', 'net_cash', 'other'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'instrument_exchange_mic_check'
                   AND conrelid = 'trade_lens.instrument'::regclass) THEN
        ALTER TABLE trade_lens.instrument ADD CONSTRAINT instrument_exchange_mic_check CHECK (
            exchange_mic IS NULL OR exchange_mic ~ '^[A-Z0-9]{4}$');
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

CREATE INDEX IF NOT EXISTS instrument_symbol_alt_idx ON trade_lens.instrument (symbol_alt) WHERE symbol_alt IS NOT NULL;
CREATE INDEX IF NOT EXISTS instrument_isin_idx ON trade_lens.instrument (isin) WHERE isin IS NOT NULL;
CREATE INDEX IF NOT EXISTS instrument_underlying_idx ON trade_lens.instrument (underlying_instrument_id);
CREATE INDEX IF NOT EXISTS instrument_asset_class_kind_idx ON trade_lens.instrument (asset_class, kind);
CREATE INDEX IF NOT EXISTS instrument_exchange_mic_symbol_idx ON trade_lens.instrument (exchange_mic, symbol);
CREATE INDEX IF NOT EXISTS instrument_figi_idx ON trade_lens.instrument (figi) WHERE figi IS NOT NULL;
CREATE INDEX IF NOT EXISTS instrument_composite_figi_idx ON trade_lens.instrument (composite_figi) WHERE composite_figi IS NOT NULL;
CREATE INDEX IF NOT EXISTS instrument_active_idx ON trade_lens.instrument (is_active, is_tradable);

DROP TRIGGER IF EXISTS instrument_updated_at ON trade_lens.instrument;
CREATE TRIGGER instrument_updated_at BEFORE UPDATE ON trade_lens.instrument
    FOR EACH ROW EXECUTE FUNCTION trade_lens.touch_updated_at();

COMMIT;

-- Have the REST API pick up the tables now, not on its next restart.
NOTIFY pgrst, 'reload schema';
