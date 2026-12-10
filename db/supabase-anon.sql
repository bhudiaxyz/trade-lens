-- Supabase: public read access to the watchlist tables for the anon key the site ships with.
--
-- Run in the Supabase SQL editor after db/schema.sql (and again after re-running it: schema.sql revokes anon's
-- access). Re-runnable; it doesn't touch rows.
-- What it allows: SELECT on every row of the three trade_lens tables, for anon and signed-in users alike, so every
-- user's watchlists are public. Writes are unchanged: only signed-in users, only their own rows (db/schema.sql).
-- The app must filter by owner to show a user only their own lists.

BEGIN;

GRANT USAGE ON SCHEMA trade_lens TO anon;
GRANT SELECT ON trade_lens.instrument, trade_lens.watchlist, trade_lens.watchlist_item TO anon;

-- Policies OR together, so this widens reads for signed-in users too; "own rows" still governs writes.
DROP POLICY IF EXISTS "public read" ON trade_lens.instrument;
DROP POLICY IF EXISTS "public read" ON trade_lens.watchlist;
DROP POLICY IF EXISTS "public read" ON trade_lens.watchlist_item;
CREATE POLICY "public read" ON trade_lens.instrument     FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read" ON trade_lens.watchlist      FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "public read" ON trade_lens.watchlist_item FOR SELECT TO anon, authenticated USING (true);

COMMIT;

NOTIFY pgrst, 'reload schema';
