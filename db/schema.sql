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

CREATE SCHEMA IF NOT EXISTS trade_lens;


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


CREATE TABLE IF NOT EXISTS trade_lens.instrument (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The market's preferred symbol: the listing exchange's ticker, or the index provider's (AAPL, SPX, UKX).
    symbol     TEXT NOT NULL CHECK (symbol = upper(symbol) AND length(symbol) BETWEEN 1 AND 20),
    -- Secondary symbol, the common data-feed (Yahoo Finance) form, when it differs (^GSPC, BP.L); NULL otherwise.
    symbol_alt TEXT UNIQUE CHECK (symbol_alt = upper(symbol_alt) AND length(symbol_alt) BETWEEN 1 AND 20
                                  AND symbol_alt <> symbol),
    -- Listing venue (NASDAQ, LSE, ...); '' when not recorded, not NULL, so the UNIQUE below still applies.
    exchange   TEXT NOT NULL DEFAULT '',
    kind       TEXT NOT NULL CHECK (kind IN ('stock', 'index', 'etf', 'fund', 'bond', 'currency', 'crypto',
                                             'commodity', 'future', 'option')),
    name       TEXT NOT NULL DEFAULT '',
    isin       TEXT UNIQUE CHECK (isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
    currency   TEXT CHECK (currency ~ '^[A-Z]{3}$'),    -- ISO 4217 quote currency (USD, GBP; GBX for pence)
    country    TEXT CHECK (country ~ '^[A-Z]{2}$'),     -- ISO 3166-1 alpha-2 (US, GB)
    sector     TEXT,
    industry   TEXT,
    -- Anything else a data source provides (website, description, constituents, ...), as a JSON object.
    details    JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(details) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (symbol, exchange)
);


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


-- An item belongs to its watchlist's user; the "own rows" policy below checks that through watchlist_id.
CREATE TABLE IF NOT EXISTS trade_lens.watchlist_item (
    watchlist_id  BIGINT NOT NULL REFERENCES trade_lens.watchlist (id) ON DELETE CASCADE,
    instrument_id BIGINT NOT NULL REFERENCES trade_lens.instrument (id) ON DELETE CASCADE,
    added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (watchlist_id, instrument_id)
);

-- The primary key covers the watchlist side; this one stops deleting an instrument scanning every item.
CREATE INDEX IF NOT EXISTS watchlist_item_instrument ON trade_lens.watchlist_item (instrument_id);


-- Access: nothing for anon; signed-in users as described at the top, enforced by the grants and policies below.
REVOKE ALL ON SCHEMA trade_lens FROM anon;
REVOKE ALL ON ALL TABLES IN SCHEMA trade_lens FROM anon;
GRANT USAGE ON SCHEMA trade_lens TO authenticated;
REVOKE ALL ON trade_lens.instrument, trade_lens.watchlist, trade_lens.watchlist_item, trade_lens.user_profile,
    trade_lens.user_preference FROM authenticated;
GRANT SELECT, INSERT ON trade_lens.instrument TO authenticated;
GRANT SELECT, INSERT, DELETE ON trade_lens.watchlist, trade_lens.watchlist_item TO authenticated;
GRANT UPDATE (name) ON trade_lens.watchlist TO authenticated;  -- renaming is the only update
-- Users read and change their own name. INSERT covers a missing row (the app saves with an upsert); the row is
-- deleted only with the account, and the timestamps are the database's own.
GRANT SELECT, INSERT (first_name, last_name), UPDATE (first_name, last_name) ON trade_lens.user_profile
    TO authenticated;
-- Likewise preferences: added and their values changed, never deleted or moved to another name or user. (So the
-- app can't use PostgREST's upsert, which also sets preference on conflict.)
GRANT SELECT, INSERT (preference, preference_value), UPDATE (preference_value) ON trade_lens.user_preference
    TO authenticated;
-- Trigger functions only: nobody calls these directly.
REVOKE ALL ON FUNCTION trade_lens.touch_updated_at(), trade_lens.create_user_profile() FROM PUBLIC, anon, authenticated;

ALTER TABLE trade_lens.instrument     ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.user_profile   ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.user_preference ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist      ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist_item ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "catalogue" ON trade_lens.instrument;
CREATE POLICY "catalogue" ON trade_lens.instrument FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- (select auth.uid()) rather than auth.uid(): evaluated once per query, not once per row.
DROP POLICY IF EXISTS "own row" ON trade_lens.user_profile;
CREATE POLICY "own row" ON trade_lens.user_profile FOR ALL TO authenticated
    USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "own rows" ON trade_lens.user_preference;
CREATE POLICY "own rows" ON trade_lens.user_preference FOR ALL TO authenticated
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

COMMIT;

-- Have the REST API pick up the tables now, not on its next restart.
NOTIFY pgrst, 'reload schema';
