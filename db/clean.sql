-- Drops the trade_lens schema: every table (db/schema.sql: the catalogue, profiles, preferences, watchlists and annotations), all their data, indexes, grants and policies,
-- so the database can be rebuilt from scratch: run this, then db/schema.sql, db/seed.sql and db/supabase-anon.sql.
-- Nothing outside the schema is touched (auth.users stays).
-- IRREVERSIBLE: there is no undo. On Supabase, check the project before running it.

DROP SCHEMA IF EXISTS trade_lens CASCADE;
