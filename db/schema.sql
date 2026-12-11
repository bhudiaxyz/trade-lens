-- Trade Lens: a shared catalogue of instruments (stocks, indices, funds, ...), and each user's named watchlists of
-- them. Supabase (PostgreSQL) only.
--
-- instrument is shared reference data with no owner: every signed-in user reads all of it and may add instruments
-- that are missing, but only the service role (SQL editor, data imports) corrects or deletes them.
-- watchlist and watchlist_item belong to the signed-in user (auth.uid()), and row-level security limits writes to
-- their own rows. The browser ships the public anon key, so these grants and policies are the only thing between it
-- and the data: here anon gets nothing (db/supabase-anon.sql then opens instrument, and only instrument, to reads).
--
-- Run in the Supabase SQL editor. Re-runnable. Then add trade_lens under Project Settings > Data API >
-- Exposed schemas, or the REST API answers 406.
--
-- A user follows an instrument by putting it in a watchlist; removing it deletes only the watchlist_item row.
-- Deleting a watchlist, or (service role) an instrument, cascades to its items.

BEGIN;

CREATE SCHEMA IF NOT EXISTS trade_lens;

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
    owner      UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (owner, name)
);

-- An item belongs to its watchlist's owner; the "own rows" policy below checks that through watchlist_id.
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
REVOKE ALL ON trade_lens.instrument, trade_lens.watchlist, trade_lens.watchlist_item FROM authenticated;
GRANT SELECT, INSERT ON trade_lens.instrument TO authenticated;
GRANT SELECT, INSERT, DELETE ON trade_lens.watchlist, trade_lens.watchlist_item TO authenticated;
GRANT UPDATE (name) ON trade_lens.watchlist TO authenticated;  -- renaming is the only update

ALTER TABLE trade_lens.instrument     ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist      ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist_item ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "catalogue" ON trade_lens.instrument;
CREATE POLICY "catalogue" ON trade_lens.instrument FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- (select auth.uid()) rather than auth.uid(): evaluated once per query, not once per row.
DROP POLICY IF EXISTS "own rows" ON trade_lens.watchlist;
DROP POLICY IF EXISTS "own rows" ON trade_lens.watchlist_item;
CREATE POLICY "own rows" ON trade_lens.watchlist FOR ALL TO authenticated
    USING (owner = (SELECT auth.uid())) WITH CHECK (owner = (SELECT auth.uid()));
-- WITH CHECK stops a client putting items in another user's watchlist (items have no UPDATE grant to move them).
CREATE POLICY "own rows" ON trade_lens.watchlist_item FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM trade_lens.watchlist w
                   WHERE w.id = watchlist_id AND w.owner = (SELECT auth.uid())))
    WITH CHECK (EXISTS (SELECT 1 FROM trade_lens.watchlist w
                        WHERE w.id = watchlist_id AND w.owner = (SELECT auth.uid())));

COMMIT;

-- Have the REST API pick up the tables now, not on its next restart.
NOTIFY pgrst, 'reload schema';
