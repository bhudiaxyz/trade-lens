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

_TODO: source layout and the responsibilities of each module._

## 3. Market data

_TODO: data sources, formats, caching._

### Watchlists (Supabase)

`db/schema.sql` creates the `trade_lens` schema. Run these in the Supabase SQL editor, in order: `db/schema.sql`, `db/seed.sql` (sample lists for one account: set its email at the top), `db/supabase-anon.sql`. Then add `trade_lens` under Project Settings > Data API > Exposed schemas. `db/clean.sql` drops the whole schema and its data, so you can rebuild from scratch.

- `instrument`: a stock or index the user follows (`symbol`, `symbol_alt`, `exchange`, `kind` of `stock` or `index`, `name`). `symbol` is the market's preferred ticker, from the listing exchange or the index provider (AAPL, SPX, UKX). `symbol_alt` holds the Yahoo Finance form (^GSPC, BP.L) where it differs, and is NULL otherwise. Symbols are upper case; one row per user per symbol and exchange.
- `watchlist`: a named group, unique per user.
- `watchlist_item`: an instrument in a watchlist. Deleting an item removes it from the group only. Unfollowing an instrument or deleting a watchlist removes its items.

Every row has an `owner` (defaults to `auth.uid()`). Signed-in users can write only their own rows, enforced by row-level security, and the only updates allowed are renames (`name`). `db/supabase-anon.sql` makes every row publicly readable, to anon and signed-in users alike, so the app must filter by `owner` to show a user only their own lists. Without that file, anon has no access at all.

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
