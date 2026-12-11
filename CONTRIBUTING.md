# Trade Lens: design

Technical design and contributor notes for Trade Lens. `README.md` stays user-facing; technical detail goes here.

## Contents

1. [Goals](#1-goals)
2. [Architecture](#2-architecture)
3. [Market data](#3-market-data)
4. [Analysis and signals](#4-analysis-and-signals)
5. [Rendering](#5-rendering)
6. [UI](#6-ui)
7. [Checks and tooling](#7-checks-and-tooling)

## 1. Goals

TODO.

## 2. Architecture

_TODO: the rest of the source layout._

- `src/data/supabase.ts`: the supabase-js client, scoped to the `trade_lens` schema. It's `null` when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` aren't set, and the app says so instead of failing.
- `src/data/database.types.ts`: types for `db/schema.sql` in the shape the Supabase type generator produces. Written by hand for now; replace it with `npx supabase gen types typescript --project-id <id> --schema trade_lens` output, and keep it in step with the schema.
- `src/data/watchlists.ts`: watchlist and catalogue queries. Row-level security does the per-user filtering.
- `src/ui/account.ts`: magic-link sign-in and sign-out. `src/ui/watchlists.ts`: list, create, rename and delete watchlists, and catalogue search to add instruments. `src/ui/dom.ts`: element builder (text via `textContent` only) and error messages.

### Supabase setup

1. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (anon or publishable key, never `service_role`) in `.env.local`. The deploy workflow reads them from the `github-pages` environment secrets.
2. Run the `db/` files (below) and expose the `trade_lens` schema.
3. Authentication > Providers: enable Email.
4. Authentication > URL Configuration: add `http://localhost:5392/trade-lens/` and the GitHub Pages URL ending `/trade-lens/` as redirect URLs, or magic links land on the wrong page.
5. Supabase's built-in mail server sends only a few auth emails an hour; set up custom SMTP before inviting other users.

## 3. Market data

_TODO: data sources, formats, caching._

### Watchlists (Supabase)

`db/schema.sql` creates the `trade_lens` schema. Run these in the Supabase SQL editor, in order: `db/schema.sql`, `db/seed.sql` (sample instruments; set an account's email at the top to also seed sample watchlists for it), `db/supabase-anon.sql`. Then add `trade_lens` under Project Settings > Data API > Exposed schemas. `db/clean.sql` drops the whole schema and its data, so you can rebuild from scratch.

- `instrument`: a shared catalogue of instruments, not owned by any user. Columns: `symbol`, `symbol_alt`, `exchange`, `kind` (stock, index, etf, fund, bond, currency, crypto, commodity, future or option), `name`, `isin`, `currency` (ISO 4217), `country` (ISO 3166 alpha-2), `sector`, `industry`, and `details`, a JSON object for anything else a data source provides. `symbol` is the market's preferred ticker, from the listing exchange or the index provider (AAPL, SPX, UKX). `symbol_alt` holds the Yahoo Finance form (^GSPC, BP.L) where it differs, and is NULL otherwise. Symbols are upper case; one row per symbol and exchange.
- `watchlist`: a user's named group, unique per user.
- `watchlist_item`: an instrument in a user's watchlist. Following an instrument means putting it in a watchlist; deleting the item removes it from that group only. Deleting a watchlist removes its items.

Signed-in users can read the whole catalogue and add missing instruments, but can't change or delete them; only the service role can (SQL editor, data imports). Each watchlist has an `owner` (defaults to `auth.uid()`), and its items belong to that owner through `watchlist_id`. Signed-in users can write only their own watchlists and items, enforced by row-level security, and the only update allowed is renaming a watchlist. `db/supabase-anon.sql` makes the instrument catalogue publicly readable (anon `SELECT` on `instrument` only). Watchlists are never public: only their signed-in owner can read or write them, so a plain `select` returns just the user's own lists. Without that file, anon has no access at all.

## 4. Analysis and signals

_TODO: indicators and signal definitions._

## 5. Rendering

_TODO: three.js scene, charts and visualisations._

## 6. UI

TODO.

## 7. Checks and tooling

- `npm run dev`: dev server.
- `npm run typecheck`.
- `npm run build`: static site in `dist/`.
- `npm run format`: Prettier.
