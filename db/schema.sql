-- Trade Lens watchlists: the stocks and indices a user follows, and named groups (watchlists) of them.
-- Supabase (PostgreSQL) only: rows belong to the signed-in user (auth.uid()), and row-level security keeps each
-- user to their own rows. The browser ships the public anon key, so these policies are the only thing between it and
-- the data: here anon gets nothing and a signed-in user only their own rows (db/supabase-anon.sql then opens
-- reads to everyone).
--
-- Run in the Supabase SQL editor. Re-runnable. Then add trade_lens under Project Settings > Data API >
-- Exposed schemas, or the REST API answers 406.
--
-- Removing an instrument from a watchlist deletes its watchlist_item row and keeps the instrument followed;
-- deleting the instrument (unfollowing) or the watchlist cascades to its items.

BEGIN;

CREATE SCHEMA IF NOT EXISTS trade_lens;

CREATE TABLE IF NOT EXISTS trade_lens.instrument (
    id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner    UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
    -- The market's preferred symbol: the listing exchange's ticker, or the index provider's (AAPL, SPX, UKX).
    symbol   TEXT NOT NULL CHECK (symbol = upper(symbol) AND length(symbol) BETWEEN 1 AND 20),
    -- Secondary symbol, the common data-feed (Yahoo Finance) form, when it differs (^GSPC, BP.L); NULL otherwise.
    symbol_alt TEXT CHECK (symbol_alt = upper(symbol_alt) AND length(symbol_alt) BETWEEN 1 AND 20
                           AND symbol_alt <> symbol),
    -- Listing venue (NASDAQ, LSE, ...); '' when not recorded, not NULL, so the UNIQUE below still applies.
    exchange TEXT NOT NULL DEFAULT '',
    kind     TEXT NOT NULL CHECK (kind IN ('stock', 'index')),
    name     TEXT NOT NULL DEFAULT '',
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (owner, symbol, exchange),
    UNIQUE (id, owner)  -- target of watchlist_item's owner-matching foreign key
);

CREATE TABLE IF NOT EXISTS trade_lens.watchlist (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner      UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (owner, name),
    UNIQUE (id, owner)
);

-- The foreign keys include owner, so an item can only join a user's own watchlist to their own instrument,
-- whatever ids a client sends.
CREATE TABLE IF NOT EXISTS trade_lens.watchlist_item (
    watchlist_id  BIGINT NOT NULL,
    instrument_id BIGINT NOT NULL,
    owner         UUID NOT NULL DEFAULT auth.uid(),
    added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (watchlist_id, instrument_id),
    FOREIGN KEY (watchlist_id, owner) REFERENCES trade_lens.watchlist (id, owner) ON DELETE CASCADE,
    FOREIGN KEY (instrument_id, owner) REFERENCES trade_lens.instrument (id, owner) ON DELETE CASCADE
);

-- The primary key covers the watchlist side; this one stops unfollowing an instrument scanning every item.
CREATE INDEX IF NOT EXISTS watchlist_item_instrument ON trade_lens.watchlist_item (instrument_id, owner);

-- Access: nothing for anon; signed-in users read and write, limited to their own rows by the policies below.
REVOKE ALL ON SCHEMA trade_lens FROM anon;
REVOKE ALL ON ALL TABLES IN SCHEMA trade_lens FROM anon;
GRANT USAGE ON SCHEMA trade_lens TO authenticated;
REVOKE ALL ON trade_lens.instrument, trade_lens.watchlist, trade_lens.watchlist_item FROM authenticated;
GRANT SELECT, INSERT, DELETE ON trade_lens.instrument, trade_lens.watchlist, trade_lens.watchlist_item
    TO authenticated;
-- Renaming is the only update: an instrument's name, a watchlist's name.
GRANT UPDATE (name) ON trade_lens.instrument, trade_lens.watchlist TO authenticated;

ALTER TABLE trade_lens.instrument     ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist      ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_lens.watchlist_item ENABLE ROW LEVEL SECURITY;

-- (select auth.uid()) rather than auth.uid(): evaluated once per query, not once per row.
DROP POLICY IF EXISTS "own rows" ON trade_lens.instrument;
DROP POLICY IF EXISTS "own rows" ON trade_lens.watchlist;
DROP POLICY IF EXISTS "own rows" ON trade_lens.watchlist_item;
CREATE POLICY "own rows" ON trade_lens.instrument FOR ALL TO authenticated
    USING (owner = (SELECT auth.uid())) WITH CHECK (owner = (SELECT auth.uid()));
CREATE POLICY "own rows" ON trade_lens.watchlist FOR ALL TO authenticated
    USING (owner = (SELECT auth.uid())) WITH CHECK (owner = (SELECT auth.uid()));
CREATE POLICY "own rows" ON trade_lens.watchlist_item FOR ALL TO authenticated
    USING (owner = (SELECT auth.uid())) WITH CHECK (owner = (SELECT auth.uid()));

COMMIT;

-- Have the REST API pick up the tables now, not on its next restart.
NOTIFY pgrst, 'reload schema';
