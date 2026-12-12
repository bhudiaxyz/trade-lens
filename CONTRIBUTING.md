# Trade Lens: design and contributor guide

## Summary

Trade Lens is a static single-page app: TypeScript and Vite in the browser, Supabase for sign-in and storage, deployed to GitHub Pages. The only server code is one Supabase Edge Function, `market`. It fetches prices, stats and search results from a market-data provider (Yahoo Finance today), because the browser can't call those providers itself. Indicators and signals are worked out in the browser, and charts are plain SVG.

The database holds:

- a shared instrument catalogue;
- curated market lists that everyone can see;
- each user's private profile, preferences and watchlists.

Row-level security in `db/schema.sql` is the security boundary: the browser ships only the public anon key.

`README.md` is for users. Everything technical lives here.

## Contents

- [Summary](#summary)
- [Contents](#contents)
- [1. Goals](#1-goals)
- [2. Architecture](#2-architecture)
    - [Source tree](#source-tree)
    - [Dependency rules](#dependency-rules)
    - [Conventions](#conventions)
    - [Start-up and sign-in](#start-up-and-sign-in)
- [3. Database](#3-database)
    - [SQL files](#sql-files)
    - [Tables](#tables)
    - [Access](#access)
    - [Changing the schema](#changing-the-schema)
- [4. Setting up](#4-setting-up)
- [5. Market data](#5-market-data)
    - [The market function](#the-market-function)
    - [Providers](#providers)
    - [Search and adding to the catalogue](#search-and-adding-to-the-catalogue)
- [6. Analysis and signals](#6-analysis-and-signals)
- [7. Rendering](#7-rendering)
- [8. UI](#8-ui)
- [9. Checks and tooling](#9-checks-and-tooling)
- [10. Contributing](#10-contributing)

## 1. Goals

- **Follow instruments:** a shared catalogue of stocks, indices, funds, currencies, crypto, commodities and futures, plus curated market lists. Each user also has a private profile and named watchlists.
- **Analyse them:** market data, indicators and signals (sections 5 to 7).
- **Stay a static site:** no app server, so it can run on GitHub Pages. The one Edge Function exists only because market data needs a server (section 5).
- three.js is installed for future 3D visualisations but isn't used yet.

## 2. Architecture

### Source tree

```text
src/
  main.ts                 entry: imports the styles; swaps sign-in and app on auth changes
  vite-env.d.ts           types for the VITE_SUPABASE_* env values
  styles/                 imported by main.ts in this order (the cascade depends on it)
    theme.css             colour variables for every theme, base elements (section 8)
    components.css        shared controls: fields and selects, buttons, toggles, hints, choice menus; wordmark, emblem
    sign-in.css           signed-out screen
    workspace.css         top bar, watchlist rail, list, quote rows, direction colours
    instrument.css        instrument panel, chart card, studies, range bars, history, stats
    layout.css            breakpoints for the signed-in view (1180 px, 760 px)
    dialog.css            Settings and the ask() dialogs
  core/
    math.ts               clamp, lerp, invLerp, a seeded generator: no imports, for any layer
  data/                   everything that talks to Supabase
    supabase.ts           supabase-js client, scoped to the trade_lens schema (null if unconfigured)
    database.types.ts     types for db/schema.sql
    user-profile.ts       the signed-in user's name
    user-preferences.ts   the signed-in user's saved preferences
    watchlists.ts         own and curated watchlists, catalogue search, adding a provider's find
    market.ts             prices, stats and search through the market function, with a one-minute cache
  analysis/               pure maths, no DOM
    indicators.ts         moving averages, Bollinger Bands, RSI, MACD, volatility; intraday test, benchmark rebase
    signals.ts            crosses of those indicators, and volume spikes
  ui/                     builds the DOM
    dom.ts                el() and svg() builders; button(), statusLine(), toggles(); error messages
    format.ts             price, currency, percent, number and date formatting
    dialog.ts             ask(): Trade Lens dialogs in place of confirm() and prompt()
    preferences.ts        saved theme, chart range, indicators and benchmark (localStorage and the account)
    settings.ts           the Settings button and dialog
    sign-in.ts            signed-out screen and its backdrop; signed-in top bar
    emblem.ts             emblem and wordmark
    watchlists.ts         signed-in view: watchlist rail, list actions, the signals screener
    instrument-search.ts  the search above a watchlist: catalogue, then the provider; Add
    url.ts                the open list and instrument in the URL and title
    quote-rows.ts         a watchlist's quote rows, and filling in their prices
    instrument.ts         instrument panel: quote, chart, range and study toggles, Compare with
    instrument-tables.ts  the panel's stats grid and history table
    choice-menu.ts        a searchable popover list behind a button (Compare with, Settings' default comparison)
    chart-options.ts      chart ranges and studies, and their labels
    charts/
      shared.ts           geometry (W, LEFT, RIGHT, TOP) and helpers shared by the charts
      sparkline.ts        watchlist-row sparkline and move badge
      price.ts            price chart, with volume, moving averages, Bollinger Bands, signals, benchmark
      panes.ts            RSI, MACD and volatility panes
  supabase/               Supabase CLI workdir (Deno, not part of the Vite build)
    functions/
      market/index.ts     the market Edge Function: HTTP, validation, limits, caching, CORS
      _shared/market/
        types.ts          request, response and provider types, shared with the browser
        providers.ts      provider registry
        yahoo.ts          Yahoo Finance provider
db/                       Supabase SQL (section 3)
public/                   icon.svg, rendered PNG icons, manifest.webmanifest
.github/workflows/        deploy-pages.yml: build and publish to GitHub Pages on pushes to main
```

### Dependency rules

- **One direction.** `ui/` uses `data/` and `analysis/`, never the reverse.
- **Pure analysis.** `analysis/` has no DOM.
- **`core/`** imports nothing, and anything may import it.
- **Shared UI vocabulary.** Within `ui/`, `chart-options.ts`, `preferences.ts`, `format.ts` and `dom.ts` import nothing from the screens.
- **The browser and the function** share exactly one file, `_shared/market/types.ts`, which is plain TypeScript with no Deno or DOM APIs. `tsconfig.json` excludes the rest of `src/supabase/functions`.
- **The browser never calls a data provider directly.** It goes through the market function.
- **Shared values are named once.** When more than one module relies on a value, it's defined in one place:

    | Value                                           | Defined in                | Used by                                                   |
    | ----------------------------------------------- | ------------------------- | --------------------------------------------------------- |
    | `MAX_INSTRUMENTS`, `QUOTE_TTL_MS`, `SEARCH_MAX` | `_shared/market/types.ts` | the function and the browser                              |
    | `WATCHLIST_NAME_MAX`                            | `data/watchlists.ts`      | matches the schema's CHECK                                |
    | `PROFILE_NAME_MAX`                              | `data/user-profile.ts`    | matches the schema's CHECK                                |
    | `PERIODS`                                       | `analysis/indicators.ts`  | the maths and the chart labels                            |
    | `DAY_S`, `isIntraday()`                         | `analysis/indicators.ts`  | see below                                                 |
    | `W`, `LEFT`, `RIGHT`, `TOP`                     | `ui/charts/shared.ts`     | the price chart and its panes, so their time axes line up |

    `isIntraday()` decides whether bars are intraday by their average spacing, not by which range was asked for. The volatility maths, the chart dates, the history table and the row tags all use it.

### Conventions

- **File layout.** Each file opens with a comment saying what it's for, then:
    1. imports;
    2. constants (exported or not);
    3. types (exported or not), then any constants built from them;
    4. functions: helpers first, then exported ones.

    A constant or type comes after everything it refers to. Statements that run at load (`Deno.serve`, `main.ts`'s start-up) come last.

- **Screens are functions, not classes.** Each builds DOM and keeps its state in closures.
- **Anything that holds a listener, observer or timer gives a way to release it.**
    - `renderInstrument` returns a cleanup function.
    - Its listener for Settings changes is tied to an `AbortController`.
    - A choice menu adds its window scroll and resize listeners only while its list is open, so it needs no cleanup.
    - The watchlist refresh timer stops itself once its view leaves the page.
- **Text goes in with `textContent`**, never as HTML (`el()` in `ui/dom.ts`).
- **Shared controls.** Build controls with the shared builders, which carry the shared styles in `components.css`, rather than styling one-offs:
    - `button(text, onClick, cls)` in `ui/dom.ts`, where `cls` is `quiet` (the default), `primary`, `small`, `danger` or `back`;
    - `statusLine()` for a screen's live messages;
    - `toggles()` for a row of pressed/unpressed buttons (`.toggles`, `.small` for secondary rows);
    - `choiceMenu()` (`ui/choice-menu.ts`) for a searchable choice;
    - `ask()` (`ui/dialog.ts`) for confirmations and short forms.

    Text fields and selects share one look, and `.hint` is the line of help under a field or heading. Each widget lives with its kind rather than all in one module; a screen's stylesheet adds only layout (`.chart-card .toggles`, `.toggles.sort-bar`).

- **Type comes from the scale** in `theme.css`: `--text-xs`, `--text-sm`, `--text-md`, `--text-lg` for text and `--title-sm`, `--title`, `--title-lg` for titles. Every font-size is one of them, except the charts' SVG text, which is sized in viewBox units. The font is set once, on the body (`--font`), and controls inherit it.
- **Pop-ups use `ask()` or a styled `<dialog>`**, never `alert`, `confirm` or `prompt`.
- **Colours are CSS variables** in `theme.css` (section 8). Don't hard-code colours elsewhere.

### Start-up and sign-in

- **No configuration.** `data/supabase.ts` is `null` when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` aren't set, and the app shows a notice instead of failing.
- **The session** lives in localStorage and refreshes itself. Every request carries the user's token, which is what `auth.uid()` in the database policies reads.
- **Auth events.** `main.ts` listens to `onAuthStateChange`. It fires once with the stored session, then on every sign-in, sign-out and token refresh.
    - The page rebuilds only when the user changes, and the rebuild is deferred out of the callback, as supabase-js advises.
    - On sign-in, a boot splash (`bootSplash()` in `ui/sign-in.ts`, the sign-in backdrop with one pip per stage) covers the start-up and names each stage as it begins: loading your settings (`syncPreferences`, before the workspace is built, so Settings and the charts open with the account's preferences), loading markets (the curated lists and the indices), loading your watchlists, fetching prices (the first rows' fill, capped at `PRICE_WAIT_MS`), and preparing your workspace (the web font, capped at `FONT_WAIT_MS`). The workspace builds underneath, and `mountWatchlists` resolves when it's ready; the splash then fades out (at once under `prefers-reduced-motion`).
    - On sign-out, it clears the list and instrument from the URL.
- **Database types.** `data/database.types.ts` is written by hand in the shape the Supabase type generator produces. You can replace it with the output of `npx supabase gen types typescript --project-id <id> --schema trade_lens`. Either way, keep it in step with `db/schema.sql`.
- **No user filters.** The `data/` queries don't filter by user: row-level security returns only the signed-in user's rows.

## 3. Database

### SQL files

All run in the Supabase SQL editor, and all are re-runnable.

| File                   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db/migration.sql`     | Brings a database made with an earlier `schema.sql` up to date, in place, keeping every row. `CREATE TABLE IF NOT EXISTS` in `schema.sql` leaves existing tables alone, so changes to them are idempotent `ALTER`s here: added columns and swapped constraints. It changes nothing on an up-to-date database.                                                                                                                                                                                                                      |
| `db/schema.sql`        | The `trade_lens` schema as a new database gets it: tables, indexes, triggers, grants and policies. Revokes anon's access.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `db/seed.sql`          | The catalogue: 477 instruments (indices, stocks, ETFs, bonds, currencies, crypto, commodities and futures), with Yahoo symbols in `symbol_alt` where they differ. Also the 16 curated market lists. Seeded instruments are updated in place on `(symbol, exchange)`, so their ids, and every watchlist item that points at them, survive a re-run. Instruments users added are left alone. Set `seed_email` at the top to also seed sample watchlists for that account; the file stops with an error if no account has that email. |
| `db/supabase-anon.sql` | Public read access for the anon key: `instrument` and the active curated lists. Re-run it after `schema.sql`.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `db/clean.sql`         | Drops the whole schema and its data. There's no undo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Run order:

- **New database:** `schema.sql`, `seed.sql`, `supabase-anon.sql`.
- **Existing database, after pulling a change to `db/`:** `migration.sql`, `schema.sql`, `seed.sql` (if it changed), `supabase-anon.sql`.

### Tables

- **`instrument`**: the shared catalogue, with no owner.
    - **Symbols.** `symbol` is the market's preferred ticker (AAPL, SPX, UKX); `symbol_alt` is the Yahoo Finance form (^GSPC, BP.L) where it differs, else NULL. Both are upper case, up to 40 characters, and must differ. One row per `(symbol, exchange)`. `exchange` is a venue label, or `''` when not recorded (indices, unknown venues); `exchange_mic` is the ISO 10383 code, where known.
    - **Kind.** `kind` is the app's vocabulary: stock, index, etf, fund, bond, currency, crypto, commodity, future, option, warrant, right, certificate, depositary_receipt, structured_product or spread_bet. `asset_class` and `subtype` refine it.
    - **Identifiers:** `isin`, `figi`, `composite_figi`, `cusip`, `sedol`, `lei`.
    - **Currencies and countries:** `currency`, `trading_currency`, `base_currency` and `quote_currency` (ISO 4217); `country` and `listing_country` (ISO 3166 alpha-2); `timezone`.
    - **Descriptive:** `sector`, `industry`, `description`, `issuer`, `website`.
    - **Lifecycle:** `trading_status`, `is_active`, `is_tradable`.
    - **Derivatives:** `underlying_instrument_id`, the expiry, maturity, notice and last-trade dates, strike and contract terms.
    - **Anything else** a data source provides goes in `details` (JSON).
    - The seed fills symbols, venue, kind, asset class, currencies and country. Nothing writes market data back to the database.
- **`catalogue_watchlist`**: a curated market list for everyone.
    - Columns: a `slug` (lower case, used in URLs), `name`, `category`, `description`, `sort_order` and `is_active`.
    - Inactive lists are hidden.
- **`catalogue_watchlist_item`**: an instrument in a curated list, with its `sort_order`. Deleting the list or the instrument removes the item.
- **`user_profile`**: one row per account.
    - Holds `first_name` and `last_name`, each 1 to 100 characters, or NULL until given.
    - A trigger on `auth.users` makes the row when an account is created, and `schema.sql` backfills accounts made before that.
    - `touch_updated_at` keeps the timestamps: `created_at` never changes after the insert, and `updated_at` moves on every update, whoever writes the row.
    - Deleting the account deletes the profile.
- **`user_preference`**: one row per `(user_id, preference)`.
    - `preference` is the name: lower case letters, digits and hyphens, up to 64 characters. `preference_value` is its value as text, up to 1,000 characters.
    - The app uses `theme`, `chart-range`, `chart-studies` and `chart-compare`, the same values it keeps in localStorage under `trade-lens:<name>`.
    - Timestamps are kept as for the profile.
- **`watchlist`**: a user's named group, with names unique per user. `user_id` defaults to `auth.uid()` and references `user_profile`, so deleting an account removes its watchlists.
- **`watchlist_item`**: an instrument in a user's watchlist. Removing an instrument from a list deletes only this row. Deleting the watchlist removes its items.

### Access

|                                                   | anon                                         | signed-in user                           | service role                                        |
| ------------------------------------------------- | -------------------------------------------- | ---------------------------------------- | --------------------------------------------------- |
| `instrument`                                      | read (with `supabase-anon.sql`)              | read, add                                | everything                                          |
| `catalogue_watchlist`, `catalogue_watchlist_item` | read active lists (with `supabase-anon.sql`) | read active lists                        | everything                                          |
| `user_profile`                                    | none                                         | own row: read, set the name              | everything (but the timestamps stay the database's) |
| `user_preference`                                 | none                                         | own rows: read, set a value              | everything (but the timestamps stay the database's) |
| `watchlist`                                       | none                                         | own rows: read, create, rename, delete   | everything                                          |
| `watchlist_item`                                  | none                                         | own watchlists' items: read, add, remove | everything                                          |

- **Refused writes.** A write the policies refuse fails with error `42501` on insert. Updates and deletes of other users' rows succeed with 0 rows.
- **No moves.** Items have no update grant, so they can't be moved between watchlists.
- **Profiles.** A signed-in user can't delete a profile, give it to another user, or set its timestamps.
- **No upsert for preferences.** `user_preference` grants `UPDATE (preference_value)` only. PostgREST's upsert also sets `preference` in its `ON CONFLICT DO UPDATE`, so it's refused. `savePreference` updates first, then inserts if nothing was updated.
- **Catalogue edits.** A signed-in user can add a missing instrument (section 5), but only the service role can correct or delete one.

### Changing the schema

- **Keep the security model.** Never weaken a grant or policy to make something work.
- **`schema.sql`** must create a new database correctly and stay re-runnable.
- **Changes to existing tables** also go in `migration.sql` as idempotent statements (`ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` then `ADD`), so an upgraded database matches a new one without losing rows.
- **Types.** Update `src/data/database.types.ts` to match.
- **Seed.** Keep it idempotent and keyed on natural keys (`(symbol, exchange)`, `slug`), never on ids.

## 4. Setting up

1. **Environment.** Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`. Use the anon or publishable key, never `service_role`. Vite bakes them into the JavaScript, so they're public by design; the policies protect the data. The deploy workflow reads them from the `github-pages` environment secrets.
2. **Database.** Run the `db/` files as in section 3. Then add `trade_lens` under Project Settings > Data API > Exposed schemas, or every request answers 406.
3. **Accounts.** Under Authentication > Providers, enable Email. There's no sign-up in the app, so add users under Authentication > Users. Each new user gets a `user_profile` row automatically and adds their name in Settings.
4. **Market function.** Run `npx supabase login`, then `npm run functions:deploy -- --project-ref <ref>`.
    - `<ref>` is the ID at the start of the project URL (`<ref>.supabase.co`), not the project's name.
    - Deploy again whenever `src/supabase/functions` changes.
    - Until it's deployed, prices fail with a CORS error in the console, because the gateway answers the preflight for a missing function with a 404.
5. **Run it.** Use `npm run dev`. `npm run build` makes a static site in `dist/`; pushes to `main` deploy it to GitHub Pages.

## 5. Market data

### The market function

`src/supabase/functions/market/index.ts` runs server-side for two reasons: data sources don't send CORS headers, and Yahoo's stats need a cookie. Supabase verifies the caller's JWT, so only signed-in users can call it; it isn't an open proxy.

It takes a POST with one of:

- **`{ instruments: InstrumentRef[], range? }`** (at most `MAX_INSTRUMENTS`, 50). Returns today's quote and the series for `range` (default 1d) for each, or `null` where the source has nothing. The watchlist rows use it twice: 1d for the prices and sparklines, and 6mo once per list (with the benchmark index) for the signal tags and relative strength. The screener uses the 6mo request too. Series carry `o`, `h` and `l` (open, high, low) for candles; a function deployed before they were added leaves them out, and the chart then draws its line. A function deployed before `range` was accepted ignores it and answers with 1-day series; the rows then skip the tags rather than read signals off intraday bars.
- **`{ instrument: InstrumentRef, range }`**. Returns today's quote, the series for `range` (1d, 5d, 1mo, 6mo, ytd, 1y, 5y, max) and stats. The instrument panel uses it.
- **`{ search: string }`** (1 to `SEARCH_MAX`, 50, characters). Returns the provider's matches as `Found` rows (symbol, name, exchange, kind). The watchlist search uses it when the catalogue has nothing.

Any request can name a `provider`; the default is the `MARKET_PROVIDER` secret, else `yahoo`. Upstream calls run at most 8 at a time. Responses are cached per function instance for `QUOTE_TTL_MS` (60 seconds), and `data/market.ts` caches quotes in the browser for the same time.

### Providers

A provider implements `MarketProvider` in `_shared/market/types.ts`:

- `resolve(ref)`: the catalogue instrument's symbol at the source, or `null` if the source can't price it. The result goes into URLs, so it must be validated here.
- `chart(symbol, range)`: quote and series (with opens, highs and lows where the source has them).
- `stats(symbol)`: fundamentals, with any field the source lacks set to null.
- `search(query)`: matches, as `Found` rows whose `kind` is one of `FoundKind`.

To add a provider (Google Finance, say), write `_shared/market/<name>.ts` and add it to `PROVIDERS` in `providers.ts`. The browser and the function don't change.

The Yahoo provider uses Yahoo's unofficial endpoints. They're undocumented, can change or rate-limit without notice, and aren't licensed for redistribution.

| Endpoint                   | Used for          | Needs                                                                        |
| -------------------------- | ----------------- | ---------------------------------------------------------------------------- |
| `v8/finance/chart`         | quotes and series | nothing                                                                      |
| `v10/finance/quoteSummary` | stats             | a session cookie and crumb, refreshed every 30 minutes or after a 401 or 403 |
| `v1/finance/search`        | search            | nothing                                                                      |

It looks instruments up by `symbol_alt`, falling back to `symbol`. Symbols must match `^[A-Z0-9^.=-]{1,20}$`. Every field of Yahoo's unversioned payloads is read through small type-checking helpers (`obj`, `arr`, `str`, `num`).

### Search and adding to the catalogue

The search box above one of the user's own lists searches as you type, `SEARCH_DELAY_MS` (250 ms) after the last key; Enter or **Search** runs it at once, and **/** anywhere outside a text field focuses it. A counter makes sure only the latest search's results are shown.

1. **The catalogue first.** `searchInstruments` matches a symbol or `symbol_alt` prefix, or a name substring, up to 20 rows. The query goes into a PostgREST filter string, where `,` `(` `)` and the wildcards are syntax, so everything but symbol and name characters is stripped.
2. **Then the provider.** If the catalogue has nothing, `searchMarket` asks the market function's `{ search }`. Yahoo's quote types map to kinds: EQUITY to stock, ETF to etf, INDEX to index, MUTUALFUND to fund, CURRENCY to currency, CRYPTOCURRENCY to crypto, FUTURE to future, OPTION to option. Other types are skipped.
3. **Adding a provider's find.** **Add** on one of these results calls `catalogueFound` (`data/watchlists.ts`) and then adds the instrument to the watchlist:
    - If a catalogue row already has the provider's symbol as its `symbol_alt`, that row is used.
    - Otherwise a new `instrument` row is inserted under the provider's symbol (`7203.T`, venue `JPX`), using the signed-in user's INSERT grant.
    - If someone else added it first, the unique `(symbol, exchange)` violation (`23505`) is caught and the existing row is read back.

    Either way, the instrument is in the shared catalogue from then on.

**Duplicates.** A result already in the list shows **Added** and can't be added again. For a provider's find, that's judged by symbol, in either form. The button is disabled while an add is in flight, and the database ignores a repeated `(watchlist_id, instrument_id)` anyway.

## 6. Analysis and signals

`src/analysis/indicators.ts` computes indicators in the browser from the chart's closes; none needs data beyond what the chart already loads. Each returns one value per bar, or null until it has enough history. They're worked out over the loaded range only, so each starts partway in: SMA 50 needs 50 bars.

| Indicator       | Calculation                                                                                                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Moving averages | simple, 20 and 50 bars                                                                                                                                                                 |
| Bollinger Bands | a 20-bar SMA, with bands 2 population standard deviations either side                                                                                                                  |
| RSI             | Wilder's, 14 bars                                                                                                                                                                      |
| MACD            | 12- and 26-bar EMAs, a 9-bar signal line and a histogram; each EMA is seeded with its period's simple average                                                                          |
| Volatility      | the 20-bar sample standard deviation of log returns, annualised in percent: √(bars per trading day × 252) for intraday bars, √(bars per year) from the time they cover for longer ones |

They were checked against StockCharts' worked RSI example (70.53) and against cases with known answers (flat and steadily rising prices). That check isn't in the repo.

`src/analysis/signals.ts` finds signals: bars where something crossed, each with the way it went (up or down). They describe what happened, not what will; nothing is labelled bullish or bearish.

- **Moving averages:** SMA 20 crossing SMA 50. Up is a golden cross, down a death cross.
- **MACD** crossing its signal line.
- **RSI** going above 70 (overbought) or below 30 (oversold). Coming back out isn't a signal.
- **Bollinger Bands:** a close going above the upper band or below the lower one. Coming back inside isn't a signal.
- **Volume** at least 2× its average over the 20 bars before. Up or down is judged by that bar's close against the one before.

A cross needs the two sides to have differed before: a line that sits exactly on the other, then leaves it, doesn't count. These were checked against series with known answers: a slide then a rally gives one golden cross; a rise then a fall gives RSI into overbought once and no signal on the way back. That check isn't in the repo either.

`rebase()` puts an index onto the instrument's first close. Each bar takes the index's latest close at or before it, matched by UTC day for daily and longer bars, since markets open at different hours.

## 7. Rendering

Charts are plain SVG built with `svg()` (`ui/charts/`). They're coloured by `--chart-up` and `--chart-down`; indicator lines use `--study-a`, `--study-b` and `--study-c`, which keep clear of amber, green and red.

- **Sparkline.** Each watchlist row has one: today's closes, with a dotted line at the previous close.
- **Price chart.** Closes with a faded area, or candlesticks (the **Candles** toggle: a wick from low to high and a body from open to close, green where it closed at or above the open), with price gridlines and time labels suited to the range.
    - **Log scale.** The **Log scale** toggle maps prices through their logarithm, so equal moves in percent get equal heights, which suits 5Y and MAX. Its gridlines are spread evenly on that scale at two significant figures (`logTicks()` in `ui/charts/shared.ts`). It needs every value above zero, and draws linear otherwise.
    - **Colour.** Over 1D the line is coloured by the move since yesterday's close; over any other range, by the move across the range.
    - **Price labels.** They sit in the left margin (`LEFT`, 64 px of an 800-unit-wide chart) in 12 px type, right-aligned. They show only as many decimals as the gridline step needs, up to 4. So a chart in the thousands reads "¥3,500" and a penny stock "$0.125".
    - **Studies.** Volume bars, moving averages and Bollinger Bands are drawn on the chart when switched on, with a legend in the top left.
    - **Panes.** RSI, MACD and volatility each get a pane underneath, with the same side margins so the time axes line up.
- **Signals.** With Signals on, each signal is a triangle at its bar: ▲ under the line for an upward cross, ▼ over it for a downward one. They use `--mark-up` and `--mark-down`, a green and a red that differ from the price line's, outlined in the panel colour so they show on it.
- **Hover.** Hovering over the price chart or a pane (or dragging sideways on a phone) marks the nearest bar with a dashed line and a dot on each line. Its values show in the top-right corner, coloured and ordered like the legend:
    - **Dates.** The readout starts with the date, `DD MMM YY` (`chartDate` in `ui/format.ts`, English months whatever the locale), with the time added for intraday bars, on the exchange's clock.
    - **Price chart values:** the close, the Bollinger Bands (upper / mid / lower) and the moving averages. Over 1D it also shows the previous close.
    - **Pane values:** the pane's lines.
    - **Signals and warm-up.** A second line names any signal on the bar. Values still warming up show "—".
    - **Code.** `hoverReadout` in `ui/charts/shared.ts` draws the readout for every chart. `linkHover` passes the pointer to every chart in the panel, so the price chart and its panes mark the same bar together.
- **Benchmark.** "Compare with" draws an index on the price chart as a dashed line, rebased to the instrument's first close.
    - On one axis, the gap between the lines is the relative performance, and the hover readout gives both moves since the start.
    - The benchmark is fetched with each load and refresh; if it fails, the chart carries on without it.

## 8. UI

- **Screens.**
    - **Signed out:** the splash (`ui/sign-in.ts`) with the title and the email and password sign-in centred on it. The backdrop is a candlestick chart drawn as SVG from a seeded random walk (`rng` in `core/math.ts`), so it's the same every load and needs no image file.
    - **Signed in:** a top bar (wordmark, then the Settings cog and Sign out on the right) and a rail down the side with two groups. **Watchlists** holds the user's own lists, with **Create** at the bottom; **Screens** holds **Recent signals**; **Market lists** holds the curated ones, in their `sort_order`. Under 760 px the rail becomes a tab strip.
    - **Lists.** A user's list shows the search box and **Rename** and **Delete** above its quote rows. A market list is read only: no search, no actions and no **×** on its rows.
- **Quote rows.** `ui/quote-rows.ts`. Each row shows the symbol and name, today's sparkline, the price and the day's move. Prices refresh every minute while the tab is visible.
    - **Ticks.** After a refresh, a price that moved flashes green or red (`tick-up`, `tick-down`), except under `prefers-reduced-motion`.
    - **Sort.** A bar above the rows sorts them by list order, top gainers or top losers (the day's move; rows without one go last). The choice holds for the session, across lists, and is re-applied after each refresh; the focused row keeps its focus.
    - **Signal tags.** A row with a signal in its last five daily bars gets a tag after the symbol: the latest signal's code and an arrow (`BB▼`, `MA▲`). The tooltip lists every one of them with its date, and screen readers get the latest in words. The tags are worked out once per list, as daily signals change once a day.
    - **Relative strength.** Under the move, each row shows its move over the last 63 daily bars (about three months) against the benchmark's over the same days, as a percentage ahead or behind: `(1 + instrument move) / (1 + benchmark move) - 1`, with the benchmark matched by day as in `rebase()`. The benchmark is Settings' default comparison, else the S&P 500 (`SPX`) if the catalogue has it; the index itself gets none.
- **Recent signals.** A read-only screen (`?list=signals`) of every instrument in the user's own watchlists, each once, with a signal in its last `RECENT_BARS` (5) daily bars, the latest signal first. It's worked out when the screen opens (`scan()` in `ui/watchlists.ts`, through `recentSignals()` in `ui/quote-rows.ts`, which the row tags use too), and again after any change to the lists. Its rows are ordinary quote rows, so they carry the tags, relative strength and the instrument panel.
- **Instrument panel.** `ui/instrument.ts`. Choosing a row opens the panel beside the rows, or in their place at 1180 px and under.
    - **Contents.** The panel shows the price and move, a chart with range buttons and study toggles, range bars (where the price sits between the day's and the 52-week low and high, `rangeBars()` in `ui/instrument-tables.ts`) and the stats the source has. The History toggle adds a table of the range's bars, newest first: close, change and volume.
    - **Refresh.** An open panel refreshes its quote and chart every minute, quietly: the chart isn't dimmed, and a failed refresh leaves the last prices up.
- **Compare with.** `choiceMenu()` in `ui/choice-menu.ts` is a button styled like **Rename** that opens a popover list, following the ARIA combobox and listbox pattern. Settings uses the same menu for the default comparison, styled there like its select.
    - **The popover.** The list is a native `popover`, so light dismiss and Escape come from the browser. It opens below the button, or above when there's more room, and follows it on scroll and resize, clamped to the visible area (`visualViewport`). With a mouse it closes when the button scrolls out of view. On touch (`pointer: coarse`) it never closes by itself and doesn't focus the search box on opening, because the on-screen keyboard resizes the view and covers the button.
    - **Keyboard.** Typing a letter on the button opens the list and starts the search. Text in the search field filters the indices by symbol or name. ↑ and ↓ move the active option (`aria-activedescendant`), Enter picks it, and Tab closes the list.
    - **Default.** A chart opens compared with the default from Settings > Charts (`chart-compare`); a choice on the chart is for that view only.
- **Settings.** `ui/settings.ts` is a native `<dialog>`. `showModal()` traps focus, closes on Escape and returns focus to the cog.
    - **Menu.** It shows who is signed in (name and email) and a row for each page with its current value: **Account** (the name, or "Add your name"), **Theme** (its name) and **Charts** (the default range, style and indicators, and comparison, e.g. "1Y · Candles, Volume · vs UKX").
    - **Navigation.** Choosing a row shows its page and focuses its heading. "← Settings" goes back and focuses the row again. Closing the dialog leaves it on the menu for next time.
    - **Account.** The Account page edits the name in place and saves it to the profile. The profile is read each time Settings opens.
- **Preferences.** `ui/preferences.ts` saves each preference in localStorage and, while signed in, to `user_preference`.
    - **At sign-in**, the account's values replace this device's, and any the account lacks are copied up from this device.
    - **After that**, each change is written to both; if the account write fails, the change still holds on this device.
    - **No flash.** An inline script in `index.html` applies the theme before first paint, so a light page never flashes dark.
    - **Defaults.** The range defaults to 1Y and the indicators to volume only. A chart's own toggles change only that view.
    - **Live updates.** Changing the defaults redraws an open chart straight away: Settings fires `trade-lens:studies-changed` on `window`, and the open panel listens for it until it closes.
- **URL.** `ui/url.ts` keeps the open list and instrument in the query string, so they can be bookmarked: `?list=<key>&symbol=<SYMBOL:EXCHANGE>`.
    - **List keys.** The key is a user list's id or a market list's slug (`listKey()`). `venue()` in `ui/format.ts` builds the symbol part.
    - **Title.** The page title follows the URL ("AVGO – US Tech – Trade Lens").
    - **Why a query string.** It's a query string, not a path, because GitHub Pages has no fallback to `index.html` for deeper paths.
    - **History.** Choosing a list or an instrument, or closing the panel, adds a history entry, so Back and Forward step through them (and Back closes the panel on a phone). Corrections, such as a renamed or deleted list, replace the entry instead.
    - **Opening a URL.** On start-up, and after signing in from a bookmark, the view opens what the URL names. A list the user can't see falls back to their first list, and an instrument not in the list opens no panel.
- **Theme.** All colours are CSS variables in `src/styles/theme.css`: Dark on `:root, [data-theme="dark"]`, and each other theme under its own `[data-theme="…"]` block. Dark is the default.
    - **Themes.** Dark, Light, Terminal (black and orange), Midnight (deep blue, teal and coral), Paper (warm light) and High contrast (black and yellow). `THEMES` in `ui/preferences.ts` lists them, and `THEME_LABELS` in `ui/settings.ts` names them.
    - **Every theme defines every variable.** Selectors aren't scoped to `:root`, so a Settings swatch (`span.swatch[data-theme=…]`) draws a theme's panel, accent, up and down colours in place.
    - **Adding a theme.** Add its block to `theme.css`, its name to `THEMES` and `THEME_LABELS`, and its page colour to the `inks` map in `index.html`'s before-paint script.
    - Dark's surfaces are navy-slate, with one amber accent (`--signal`) for actions; each theme picks its own accent.
    - Green and red are kept for direction: price moves (`--up`, `--down`) and signal markers (`--mark-up`, `--mark-down`).
    - Focus rings use `--focus`, which darkens in the light theme so it stays visible on white.
    - Type is IBM Plex Sans (Google Fonts) with tabular numerals, at the sizes of the type scale (section 2, Conventions): titles at weight 600, controls at 500, text at 400.
- **Emblem and icons.** The emblem is a lens over three candlesticks in an uptrend. `ui/emblem.ts` draws it inline, coloured by the theme. `public/icon.svg` is the same mark with fixed colours on a navy tile.
    - `apple-touch-icon.png` (180 px), `icon-192.png` and `icon-512.png` are rendered from `icon.svg`, and must be re-rendered when it changes.
    - `manifest.webmanifest` lists them.
- **Accessibility.**
    - Plain buttons, forms and labels.
    - Status messages in `role="status"` regions.
    - Focus returns to the list after re-renders.
    - Visible focus rings.
    - Keyboard support in every control.
    - The splash's price line doesn't animate under `prefers-reduced-motion`.
- **Dialogs.** `ask()` in `ui/dialog.ts` covers confirmations and short forms (Delete and Rename). It's a native `<dialog>`, styled by `.dialog` like Settings, with a title, an optional message and any number of required text fields. It resolves to the trimmed field values in order (`[]` for a plain confirmation), or to `null` on Cancel, Escape or a click on the backdrop.

## 9. Checks and tooling

| Command                                           | What it does                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `npm run dev`                                     | dev server on <http://localhost:5392/trade-lens/>                                           |
| `npm run typecheck`                               | `tsc --noEmit`                                                                              |
| `npm run build`                                   | typecheck, then a static site in `dist/`                                                    |
| `npm run preview`                                 | serve `dist/` on the same port                                                              |
| `npm run format`                                  | Prettier                                                                                    |
| `npm run functions:check`                         | `deno check` the market function                                                            |
| `npm run functions:deploy -- --project-ref <ref>` | deploy it (`supabase --workdir src`, since the CLI's `supabase/` folder lives under `src/`) |

Deno and the Supabase CLI are devDependencies, so neither needs a global install.

There's no automated test suite yet. Two parts have been tested against stand-ins, but those harnesses aren't in the repo:

- **The SQL** (grants, policies, triggers, seeding, and the upgrade through `migration.sql` compared with a new install), using PGlite for Supabase's roles and `auth` schema.
- **The UI flows**, using Playwright against a mocked Supabase.

## 10. Contributing

- **Before you start,** read the files you're changing and the section above that covers them. Keep changes small and in the existing style. Don't add dependencies the task doesn't need.
- **TypeScript:** no `any`, `@ts-ignore` or loosened compiler settings. Browser code uses no Node-only APIs and does no allocation or DOM queries in a frame loop.
- **After a change,** run `npm run typecheck`. Also run:
    - `npm run build` for UI or build changes;
    - `npm run functions:check` for the function.
    - `npm run format` on the files you touched.
- **Visual changes:** check a desktop and a phone viewport, in a dark and a light theme.
- **Common changes:**
    - **A new chart style or scale** (like Candles and Log scale): add it to `Study` and `STUDY_LABELS` in `ui/chart-options.ts`, which gives it a toggle and a Settings default, then handle it in `ui/charts/price.ts`.
    - **A new indicator:** add the maths to `analysis/indicators.ts` (and a signal to `signals.ts` if it has one), its label and toggle to `ui/chart-options.ts`, then draw it in `ui/charts/price.ts` or a pane in `panes.ts`.
    - **A new preference:** add its name to `ui/preferences.ts` (and to `SYNCED` if it should follow the account). The database needs no change.
    - **A new market list:** add it to the catalogue lists in `db/seed.sql`, with members as `SYMBOL` or `SYMBOL:EXCHANGE` where a symbol is listed on more than one venue.
    - **A new provider:** see section 5.
    - **A schema change:** see section 3.
- **Docs:** when a change makes any of this out of date, update it in the same change. `README.md` stays user-facing.
- **Never commit secrets.** `.env.local` is ignored; only the anon key goes in the browser.
