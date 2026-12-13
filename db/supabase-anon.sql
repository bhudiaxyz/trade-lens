-- Supabase: public read access to the instrument catalogue and the curated catalogue watchlists, for the anon key the
-- site ships with.
--
-- Run in the Supabase SQL editor after db/schema.sql (and again after re-running it: schema.sql revokes anon's
-- access). Re-runnable; it doesn't touch rows.
-- What it allows: SELECT on trade_lens.instrument and on the active catalogue watchlists and their items, as signed-in
-- users see them. Nothing else: user_profile, user_preference, watchlist, watchlist_item and user_annotation stay
-- private, readable and writable only by their signed-in user (db/schema.sql), and anon can't write the catalogue.

BEGIN;

GRANT USAGE ON SCHEMA trade_lens TO anon;

-- The catalogue and its curated watchlists are public. A policy alone gives nothing: anon needs the grant as well.
GRANT SELECT ON trade_lens.instrument, trade_lens.catalogue_watchlist, trade_lens.catalogue_watchlist_item TO anon;

DROP POLICY IF EXISTS "public read" ON trade_lens.instrument;
CREATE POLICY "public read" ON trade_lens.instrument FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "public read" ON trade_lens.catalogue_watchlist;
CREATE POLICY "public read" ON trade_lens.catalogue_watchlist FOR SELECT TO anon USING (is_active);

DROP POLICY IF EXISTS "public read" ON trade_lens.catalogue_watchlist_item;
CREATE POLICY "public read" ON trade_lens.catalogue_watchlist_item FOR SELECT TO anon
    USING (EXISTS (SELECT 1 FROM trade_lens.catalogue_watchlist cw
                   WHERE cw.id = catalogue_watchlist_id AND cw.is_active));

-- Watchlists, profiles and preferences are never public; only available to the signed-in user
REVOKE ALL ON trade_lens.user_profile, trade_lens.user_preference,
    trade_lens.watchlist, trade_lens.watchlist_item, trade_lens.user_annotation
    FROM anon;
DROP POLICY IF EXISTS "public read" ON trade_lens.user_profile;
DROP POLICY IF EXISTS "public read" ON trade_lens.user_preference;
DROP POLICY IF EXISTS "public read" ON trade_lens.watchlist;
DROP POLICY IF EXISTS "public read" ON trade_lens.watchlist_item;
DROP POLICY IF EXISTS "public read" ON trade_lens.user_annotation;

COMMIT;

NOTIFY pgrst, 'reload schema';
