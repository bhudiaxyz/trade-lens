-- Supabase: public read access to the instrument catalogue for the anon key the site ships with.
--
-- Run in the Supabase SQL editor after db/schema.sql (and again after re-running it: schema.sql revokes anon's
-- access). Re-runnable; it doesn't touch rows.
-- What it allows: SELECT on trade_lens.instrument, for anon and signed-in users alike. Nothing else: user_profile,
-- user_preference, watchlist and watchlist_item stay private, readable and writable only by their signed-in user
-- (db/schema.sql), and anon can't write the catalogue.

BEGIN;

GRANT USAGE ON SCHEMA trade_lens TO anon;
GRANT SELECT ON trade_lens.instrument TO anon;

DROP POLICY IF EXISTS "public read" ON trade_lens.instrument;
CREATE POLICY "public read" ON trade_lens.instrument FOR SELECT TO anon USING (true);

-- Watchlists, profiles and preferences are never public: take back anything an earlier version of this file granted.
REVOKE ALL ON trade_lens.watchlist, trade_lens.watchlist_item, trade_lens.user_profile, trade_lens.user_preference
    FROM anon;
DROP POLICY IF EXISTS "public read" ON trade_lens.watchlist;
DROP POLICY IF EXISTS "public read" ON trade_lens.watchlist_item;

COMMIT;

NOTIFY pgrst, 'reload schema';
