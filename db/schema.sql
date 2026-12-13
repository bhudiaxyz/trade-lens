-- Trade Lens: a shared catalogue of instruments (stocks, indices, funds, ...), each user's profile (their name) and
-- preferences (theme, chart defaults), their named watchlists of instruments, and their notes and price lines on
-- instruments. Supabase (PostgreSQL) only.
--
-- instrument is shared reference data with no owner: every signed-in user reads all of it and may add instruments
-- that are missing, but only the service role (SQL editor, data imports) corrects or deletes them.
-- catalogue_watchlist and catalogue_watchlist_item are curated lists for everyone (db/seed.sql): signed-in users read
-- the active ones; only the service role writes them.
-- user_profile, user_preference, watchlist, watchlist_item and user_annotation belong to the signed-in user (auth.uid()), and
-- row-level security limits reads and writes to their own rows. The browser ships the public anon key, so these
-- grants and policies are the only thing between it and the data: here anon gets nothing (db/supabase-anon.sql then
-- opens instrument and the active catalogue watchlists, and only those, to reads).
--
-- Run in the Supabase SQL editor. Re-runnable. Then add trade_lens under Project Settings > Data API >
-- Exposed schemas, or the REST API answers 406. For a database made with an earlier version, run db/migration.sql
-- first: CREATE TABLE IF NOT EXISTS leaves existing tables as they are, so their new columns come from there.
--
-- A user follows an instrument by putting it in a watchlist; removing it deletes only the watchlist_item row.
-- Deleting a watchlist, or (service role) an instrument, cascades to its items. Deleting an account removes its
-- profile, and with it the preferences, watchlists and annotations.

BEGIN;

CREATE SCHEMA IF NOT EXISTS trade_lens;

-- ============== trade_lens.user_profile ==============

-- One row per user, made when their account is created (trade_lens_new_user below); they add their name in the app,
-- so the names are NULL until then. Watchlists hang off it.
CREATE TABLE IF NOT EXISTS trade_lens.user_profile (
    user_id    UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
    first_name TEXT CHECK (length(btrim(first_name)) BETWEEN 1 AND 100),
    last_name  TEXT CHECK (length(btrim(last_name)) BETWEEN 1 AND 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The database keeps the timestamps, whoever writes the row (a client, the SQL editor, the service role): created_at
-- never changes after the insert, and updated_at is the time of the latest update.
CREATE OR REPLACE FUNCTION trade_lens.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS user_profile_updated_at ON trade_lens.user_profile;
CREATE TRIGGER user_profile_updated_at BEFORE UPDATE ON trade_lens.user_profile
    FOR EACH ROW EXECUTE FUNCTION trade_lens.touch_updated_at();

-- Every account gets a profile as it's created. SECURITY DEFINER because the insert happens during sign-up, before
-- the user has a session to pass the row-level security check with; it inserts only the new account's own row.
CREATE OR REPLACE FUNCTION trade_lens.create_user_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = '' AS $$
BEGIN
    INSERT INTO trade_lens.user_profile (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trade_lens_new_user ON auth.users;
CREATE TRIGGER trade_lens_new_user AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION trade_lens.create_user_profile();

-- Accounts made before the trigger existed.
INSERT INTO trade_lens.user_profile (user_id) SELECT id FROM auth.users ON CONFLICT (user_id) DO NOTHING;

-- ============== trade_lens.user_preference ==============

-- A user's settings that follow them between devices, one row per named preference ('theme', 'chart-range', ...).
-- The app decides the names and what the values mean; here they're only bounded. Same rules as user_profile: the
-- user reads and sets their own, can't delete them (they go with the account), and the timestamps are the
-- database's.
CREATE TABLE IF NOT EXISTS trade_lens.user_preference (
    user_id          UUID NOT NULL DEFAULT auth.uid() REFERENCES trade_lens.user_profile (user_id) ON DELETE CASCADE,
    preference       TEXT NOT NULL CHECK (preference ~ '^[a-z][a-z0-9-]{0,63}$'),
    preference_value TEXT NOT NULL CHECK (length(preference_value) <= 1000),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, preference)
);

DROP TRIGGER IF EXISTS user_preference_updated_at ON trade_lens.user_preference;
CREATE TRIGGER user_preference_updated_at BEFORE UPDATE ON trade_lens.user_preference
    FOR EACH ROW EXECUTE FUNCTION trade_lens.touch_updated_at();

-- ============== trade_lens.instrument ==============

CREATE TABLE IF NOT EXISTS trade_lens.instrument (
    id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    -- Canonical listing/provider-facing symbol. A symbol is unique only within its venue.
    symbol                  TEXT NOT NULL CHECK (symbol = upper(symbol) AND length(symbol) BETWEEN 1 AND 40),
    -- Convenience/legacy alternate symbol (often Yahoo Finance). Prefer details.vendor_symbols for multiple feeds.
    symbol_alt              TEXT CHECK (symbol_alt = upper(symbol_alt) AND length(symbol_alt) BETWEEN 1 AND 40
                                                AND symbol_alt <> symbol),
    exchange                TEXT NOT NULL DEFAULT '', -- Legacy venue label, e.g. NASDAQ, LSE, CME, OTC.
    exchange_mic            TEXT CHECK (exchange_mic ~ '^[A-Z0-9]{4}$'), -- ISO 10383 MIC, where known.

    -- kind retains the existing application vocabulary; subtype refines it without multiplying top-level kinds.
    kind                    TEXT NOT NULL CHECK (kind IN (
                                'stock', 'index', 'etf', 'fund', 'bond', 'currency', 'crypto',
                                'commodity', 'future', 'option', 'warrant', 'right', 'certificate',
                                'depositary_receipt', 'structured_product', 'spread_bet'
                            )),
    asset_class             TEXT CHECK (asset_class IN (
                                'equity', 'fixed_income', 'foreign_exchange', 'digital_asset',
                                'commodity', 'derivative', 'index', 'multi_asset', 'volatility', 'other'
                            )),
    subtype                 TEXT, -- e.g. common_stock, ADR, equity_index, spot_fx, future_root, option_contract.
    name                    TEXT NOT NULL DEFAULT '',
    description             TEXT,
    issuer                  TEXT,
    website                 TEXT,

    -- Standard identifiers. These are optional because coverage varies by asset class and vendor.
    isin                    TEXT CHECK (isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
    figi                    TEXT,
    composite_figi          TEXT,
    cusip                   TEXT,
    sedol                   TEXT,
    lei                     TEXT,

    -- Legacy currency/country fields retained for existing clients; currency is the quote/price currency.
    currency                TEXT CHECK (currency ~ '^[A-Z]{3}$'),
    country                 TEXT CHECK (country ~ '^[A-Z]{2}$'),
    trading_currency        TEXT CHECK (trading_currency ~ '^[A-Z]{3}$'),
    base_currency           TEXT CHECK (base_currency ~ '^[A-Z]{3}$'),
    quote_currency          TEXT CHECK (quote_currency ~ '^[A-Z]{3}$'),
    listing_country         TEXT CHECK (listing_country ~ '^[A-Z]{2}$'),
    timezone                TEXT, -- IANA zone, e.g. Europe/London; application validates against its TZ database.

    sector                  TEXT,
    industry                TEXT,

    -- Lifecycle and tradability. An index can be active as a benchmark but not directly tradable.
    trading_status          TEXT NOT NULL DEFAULT 'active' CHECK (trading_status IN (
                                'active', 'inactive', 'suspended', 'delisted', 'expired', 'prelaunch', 'unknown'
                            )),
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    is_tradable             BOOLEAN NOT NULL DEFAULT TRUE,

    -- Derivative contract details. Contract instances should reference their underlying instrument.
    underlying_instrument_id BIGINT REFERENCES trade_lens.instrument (id) ON DELETE SET NULL,
    expiry_date             DATE,
    maturity_date           DATE,
    first_notice_date       DATE,
    last_trade_date         DATE,
    strike_price            NUMERIC(30, 10) CHECK (strike_price IS NULL OR strike_price >= 0),
    option_right            TEXT CHECK (option_right IN ('call', 'put')),
    exercise_style          TEXT CHECK (exercise_style IN ('american', 'european', 'bermudan', 'asian', 'other')),
    settlement_type         TEXT CHECK (settlement_type IN ('cash', 'physical', 'crypto', 'net_cash', 'other')),
    contract_multiplier     NUMERIC(30, 10) CHECK (contract_multiplier IS NULL OR contract_multiplier > 0),
    contract_size           NUMERIC(30, 10) CHECK (contract_size IS NULL OR contract_size > 0),
    tick_size               NUMERIC(30, 10) CHECK (tick_size IS NULL OR tick_size > 0),
    lot_size                NUMERIC(30, 10) CHECK (lot_size IS NULL OR lot_size > 0),
    coupon_rate             NUMERIC(12, 8) CHECK (coupon_rate IS NULL OR coupon_rate >= 0),

    -- Flexible provider payloads, classifications, trading sessions, aliases and product-specific attributes.
    details                 JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(details) = 'object'),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (symbol, exchange)
    -- Contract fields remain nullable so reference records can be staged and enriched progressively.
);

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


-- ============== trade_lens.watchlist ==============

CREATE TABLE IF NOT EXISTS trade_lens.watchlist (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    UUID NOT NULL DEFAULT auth.uid() REFERENCES trade_lens.user_profile (user_id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, name)
);

-- Earlier versions keyed watchlists on owner (a reference to auth.users). Move them onto user_id and user_profile
-- in place, keeping every row; every owner has a profile by now (the backfill above).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'trade_lens' AND table_name = 'watchlist' AND column_name = 'owner') THEN
        ALTER TABLE trade_lens.watchlist RENAME COLUMN owner TO user_id;
        ALTER TABLE trade_lens.watchlist DROP CONSTRAINT watchlist_owner_fkey;
        ALTER TABLE trade_lens.watchlist ADD CONSTRAINT watchlist_user_id_fkey
            FOREIGN KEY (user_id) REFERENCES trade_lens.user_profile (user_id) ON DELETE CASCADE;
        ALTER TABLE trade_lens.watchlist RENAME CONSTRAINT watchlist_owner_name_key TO watchlist_user_id_name_key;
    END IF;
END $$;

-- ============== trade_lens.watchlist_item ==============

-- An item belongs to its watchlist's user; the "own rows" policy below checks that through watchlist_id.
CREATE TABLE IF NOT EXISTS trade_lens.watchlist_item (
    watchlist_id  BIGINT NOT NULL REFERENCES trade_lens.watchlist (id) ON DELETE CASCADE,
    instrument_id BIGINT NOT NULL REFERENCES trade_lens.instrument (id) ON DELETE CASCADE,
    added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (watchlist_id, instrument_id)
);

-- The primary key covers the watchlist side; this one stops deleting an instrument scanning every item.
CREATE INDEX IF NOT EXISTS watchlist_item_instrument ON trade_lens.watchlist_item (instrument_id);

-- ============== trade_lens.catalogue_watchlist ==============

-- Curated, global catalogue watchlists. These are application-wide editorial lists, not owned by users.
-- Users can browse/follow these lists but cannot mutate them; only trusted seed/import processes maintain them.
CREATE TABLE IF NOT EXISTS trade_lens.catalogue_watchlist (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug        TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
    name        TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    category    TEXT NOT NULL CHECK (category IN (
                    'indices', 'equities', 'etfs', 'fixed_income', 'commodities',
                    'crypto', 'foreign_exchange', 'derivatives', 'markets', 'other'
                )),
    description TEXT NOT NULL DEFAULT '',
    sort_order  INTEGER NOT NULL DEFAULT 100,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============== trade_lens.catalogue_watchlist_item ==============

CREATE TABLE IF NOT EXISTS trade_lens.catalogue_watchlist_item (
    catalogue_watchlist_id BIGINT NOT NULL REFERENCES trade_lens.catalogue_watchlist (id) ON DELETE CASCADE,
    instrument_id          BIGINT NOT NULL REFERENCES trade_lens.instrument (id) ON DELETE CASCADE,
    sort_order             INTEGER NOT NULL DEFAULT 100,
    added_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (catalogue_watchlist_id, instrument_id)
);

CREATE INDEX IF NOT EXISTS catalogue_watchlist_item_instrument
    ON trade_lens.catalogue_watchlist_item (instrument_id);
CREATE INDEX IF NOT EXISTS catalogue_watchlist_active_order
    ON trade_lens.catalogue_watchlist (is_active, sort_order);

DROP TRIGGER IF EXISTS catalogue_watchlist_updated_at ON trade_lens.catalogue_watchlist;
CREATE TRIGGER catalogue_watchlist_updated_at BEFORE UPDATE ON trade_lens.catalogue_watchlist
    FOR EACH ROW EXECUTE FUNCTION trade_lens.touch_updated_at();

-- ============== trade_lens.user_annotation ==============

-- A user's own notes on an instrument and the prices they've marked on its chart: one row per user and instrument,
-- made the first time they save either. Same rules as user_preference: read and changed by its user only, never
-- deleted (an empty note and no prices clears it) or moved to another instrument, and the timestamps are the
-- database's.
CREATE TABLE IF NOT EXISTS trade_lens.user_annotation (
    user_id       UUID NOT NULL DEFAULT auth.uid() REFERENCES trade_lens.user_profile (user_id) ON DELETE CASCADE,
    instrument_id BIGINT NOT NULL REFERENCES trade_lens.instrument (id) ON DELETE CASCADE,
    note          TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
    price_levels  NUMERIC[] NOT NULL DEFAULT '{}' CHECK (cardinality(price_levels) <= 10),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, instrument_id)
);

DROP TRIGGER IF EXISTS user_annotation_updated_at ON trade_lens.user_annotation;
CREATE TRIGGER user_annotation_updated_at BEFORE UPDATE ON trade_lens.user_annotation
    FOR EACH ROW EXECUTE FUNCTION trade_lens.touch_updated_at();

-- ============== Access Policies ==============

-- Access: nothing for anon; signed-in users as described at the top, enforced by the grants and policies below.
REVOKE ALL ON SCHEMA trade_lens FROM anon;
REVOKE ALL ON ALL TABLES IN SCHEMA trade_lens FROM anon;

GRANT USAGE ON SCHEMA trade_lens TO authenticated;
REVOKE ALL ON trade_lens.instrument, trade_lens.watchlist, trade_lens.watchlist_item, trade_lens.user_profile,
    trade_lens.user_preference, trade_lens.catalogue_watchlist, trade_lens.catalogue_watchlist_item,
    trade_lens.user_annotation FROM authenticated;

GRANT SELECT, INSERT ON trade_lens.instrument TO authenticated;
GRANT SELECT, INSERT, DELETE ON trade_lens.watchlist, trade_lens.watchlist_item TO authenticated;
GRANT UPDATE (name) ON trade_lens.watchlist TO authenticated;  -- renaming is the only update
GRANT SELECT ON trade_lens.catalogue_watchlist, trade_lens.catalogue_watchlist_item TO authenticated;  -- read only

-- Users read and change their own name. INSERT covers a missing row (the app saves with an upsert); the row is
-- deleted only with the account, and the timestamps are the database's own.
GRANT SELECT, INSERT (first_name, last_name), UPDATE (first_name, last_name) ON trade_lens.user_profile
    TO authenticated;

-- Likewise preferences: added and their values changed, never deleted or moved to another name or user. (So the
-- app can't use PostgREST's upsert, which also sets preference on conflict.)
GRANT SELECT, INSERT (preference, preference_value), UPDATE (preference_value) ON trade_lens.user_preference
    TO authenticated;

-- And annotations: added, and their note and prices changed.
GRANT SELECT, INSERT (instrument_id, note, price_levels), UPDATE (note, price_levels) ON trade_lens.user_annotation
    TO authenticated;

-- Trigger functions only: nobody calls these directly.
REVOKE ALL ON FUNCTION trade_lens.touch_updated_at(), trade_lens.create_user_profile() FROM PUBLIC, anon, authenticated;

ALTER TABLE trade_lens.instrument     ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.user_profile   ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.user_preference ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.user_annotation ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist      ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.catalogue_watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.catalogue_watchlist_item ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "catalogue" ON trade_lens.instrument;
CREATE POLICY "catalogue" ON trade_lens.instrument FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- (select auth.uid()) rather than auth.uid(): evaluated once per query, not once per row.
DROP POLICY IF EXISTS "own row" ON trade_lens.user_profile;
CREATE POLICY "own row" ON trade_lens.user_profile FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "own rows" ON trade_lens.user_preference;
CREATE POLICY "own rows" ON trade_lens.user_preference FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "own rows" ON trade_lens.user_annotation;
CREATE POLICY "own rows" ON trade_lens.user_annotation FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "own rows" ON trade_lens.watchlist;
DROP POLICY IF EXISTS "own rows" ON trade_lens.watchlist_item;
CREATE POLICY "own rows" ON trade_lens.watchlist FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- WITH CHECK stops a client putting items in another user's watchlist (items have no UPDATE grant to move them).
CREATE POLICY "own rows" ON trade_lens.watchlist_item FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM trade_lens.watchlist w
                   WHERE w.id = watchlist_id AND w.user_id = (SELECT auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM trade_lens.watchlist w
                        WHERE w.id = watchlist_id AND w.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "read global catalogue watchlists" ON trade_lens.catalogue_watchlist;
CREATE POLICY "read global catalogue watchlists" ON trade_lens.catalogue_watchlist
    FOR SELECT TO authenticated USING (is_active);

DROP POLICY IF EXISTS "read global catalogue watchlist items" ON trade_lens.catalogue_watchlist_item;
CREATE POLICY "read global catalogue watchlist items" ON trade_lens.catalogue_watchlist_item
    FOR SELECT TO authenticated USING (EXISTS (
        SELECT 1 FROM trade_lens.catalogue_watchlist cw
        WHERE cw.id = catalogue_watchlist_id AND cw.is_active
    ));

COMMIT;

-- Have the REST API pick up the tables now, not on its next restart.
NOTIFY pgrst, 'reload schema';
