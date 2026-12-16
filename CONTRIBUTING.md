# Trade Lens: design and contributor guide

## Summary

Trade Lens is a static single-page app: TypeScript and Vite in the browser, Supabase for sign-in and storage, deployed to GitHub Pages. The only server code is one Supabase Edge Function, `market`. It fetches prices, stats and search results from a market-data provider (Yahoo Finance today), because the browser can't call those providers itself. Indicators and signals are worked out in the browser, and charts are plain SVG.

The database holds:

- a shared instrument catalogue;
- curated market lists that everyone can see;
- each user's private profile, preferences, watchlists and annotations (notes and marked prices).

Row-level security in `db/schema.sql` is the security boundary: the browser ships only the public anon key.

`README.md` is for users. Everything technical lives here.

## Contents

- [Summary](#summary)
- [Contents](#contents)
- [1. Goals](#1-goals)
- [2. Architecture](#2-architecture)
    - [Layers](#layers)
    - [Where new code goes](#where-new-code-goes)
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

### Layers

The browser code is in seven layers. Each may import only what its row allows, always from earlier layers, so the maths and the data never depend on the screens, and generic UI never depends on trading.

| #   | Layer         | Holds                                                                                                                            | May import                                    | DOM | Network         |
| --- | ------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --- | --------------- |
| 1   | `lib/`        | pure helpers: `math.ts` (clamp, lerp, a seeded generator) and `format.ts` (numbers, dates, zones)                                | nothing                                       | no  | no              |
| 2   | `analysis/`   | the maths and domain logic: indicators, signals, performance, the backtest, the screener's scan, the technical summary's rows    | `lib/`                                        | no  | no              |
| 3   | `data/`       | Supabase and the market function, and the types they return                                                                      | `lib/`                                        | no  | yes             |
| 4   | `config/`     | what the app offers: chart ranges, the study catalogue and its groups (`chart-options.ts`)                                       | `lib/`, `analysis/`                           | no  | no              |
| 4   | `state/`      | what the user has chosen: preferences with their change events, and the URL                                                      | `lib/`, `analysis/`, `config/`, `data/`       | no  | through `data/` |
| 5   | `components/` | generic UI that knows nothing about trading: `el()`, buttons, toggles, folds, search boxes, dialogs, the choice menu, the emblem | `lib/`                                        | yes | no              |
| 6   | `charts/`     | the SVG charts, drawn from `Point`s (`analysis/bars.ts`)                                                                         | `lib/`, `analysis/`, `config/`, `components/` | yes | no              |
| 7   | `features/`   | the screens: the lists' views, the instrument panel, Settings, Help; `shared/` for what more than one uses                       | everything above                              | yes | through `data/` |
| 7   | `app/`        | the shell: sign-in and the top bar, and the signed-in workspace (`app/watchlists/`) that puts the features together              | everything above, including `features/`       | yes | through `data/` |

`main.ts` starts the app and may import anything. `styles/` is CSS, imported by `main.ts` in order. `supabase/` is the Edge Function (Deno), apart from the build.

Why it's split this way:

- **Pure code is testable.** Everything in `lib/` and `analysis/` runs in Deno with no browser, so `npm run smoke` checks it directly. Logic that a screen works out (a row's figures, a summary's rows, a scan) goes in `analysis/` as data, and the screen only draws it.
- **Data is a boundary.** Only `data/` calls Supabase or the market function. Any layer may import its _types_ (a `Quote`, a `Series`), which vanish at build time; only `state/` and the screens call its functions.
- **Generic is generic.** A component in `components/` takes plain values and callbacks and knows no instrument, list or preference, so any screen can use it. A control that knows trading (the comparison picker, with its instruments and line colours) is a feature's, in `features/shared/`.
- **What's offered, what's chosen.** `config/` is fixed for every user (the studies and their labels); `state/` is per user and changes (the saved defaults, the open list). A setting's save is in `state/` and fires an event every open view listens for.
- **Features don't import each other.** A feature that needs another's code means that code is shared: move it down (to `analysis/` if it's logic, `components/` if it's generic UI, `features/shared/` if it's trading UI). Only `app/` composes features: the workspace places the list views and the instrument panel side by side.

### Where new code goes

| You're adding                                                        | Put it in                                               |
| -------------------------------------------------------------------- | ------------------------------------------------------- |
| An indicator, signal, statistic or any number worked out from prices | `analysis/` (and a check in `scripts/smoke.ts`)         |
| A formatter or a small pure helper                                   | `lib/`                                                  |
| A query, or a call to the market function                            | `data/`                                                 |
| A study, range, or a label shown in more than one place              | `config/chart-options.ts`                               |
| A saved setting                                                      | `state/preferences.ts`, with a change event (section 8) |
| A control or widget with no trading in it                            | `components/` (styles in `components.css`)              |
| A chart, pane or overlay                                             | `charts/`                                               |
| A view of a list                                                     | `features/lists/`, built from `RowStat`                 |
| Something on the instrument panel                                    | `features/instrument/`                                  |
| A Settings page                                                      | `features/settings/`, a `Section` per menu row          |
| Trading UI two features use                                          | `features/shared/`                                      |
| Part of the signed-in layout (the rail, the index strip, the search) | `app/watchlists/`                                       |

Day to day:

- **Start from the data.** Work out the numbers in `analysis/` first and check them in the smoke tests, then draw them. A screen file that imports many indicator functions is a sign its maths belongs in `analysis/`.
- **Keep files to one job.** A file over 300 lines or so usually holds two: split along what changes together (the panel keeps its loading and redraw, and its quote line, study toggles and keys are files of their own).
- **Name a value once.** A constant more than one module relies on lives in the lowest layer that needs it (see the table below), not in whichever screen used it first.
- **Moving files.** Move with `mv` (or the editor), then fix the imports; `npm run typecheck` finds what's broken and `npm run layers` what's in the wrong layer. Update the source tree below and any path named in these docs or in comments.

### Source tree

```text
src/
  main.ts                 entry: imports the styles; swaps sign-in and app on auth changes
  vite-env.d.ts           types for the VITE_SUPABASE_* env values
  styles/                 imported by main.ts in this order (the cascade depends on it)
    theme.css             colour variables for every theme, base elements (section 8)
    components.css        shared controls: fields and selects, buttons, toggles, folds, hints, choice menus; wordmark, emblem
    sign-in.css           signed-out screen
    workspace.css         top bar, index ticker, watchlist rail, quote rows, direction colours
    lists.css             a list's views: view and sort bar, returns, correlation, heatmap, screener screens
    instrument.css        instrument panel, chart card, studies, comparisons, track record, history, stats, notes
    chart.css             the SVG charts: price chart and panes, lines, marks, legends, pointer tools
    layout.css            breakpoints for the signed-in view (1180 px, 760 px)
    dialog.css            Settings, Help and the ask() dialogs
  lib/                    1. pure helpers, importing nothing
    math.ts               clamp, lerp, invLerp, a seeded generator
    format.ts             price, currency, percent, number and date formatting; time zones
  analysis/               2. pure maths and domain logic, no DOM, no network
    bars.ts               Point (a bar), points() from a series, seriesSignals()
    indicators.ts         moving averages, Bollinger Bands, RSI, MACD, volatility, ATR, support and resistance,
                          pivots, Heikin-Ashi, drawdown, VWAP, prior highs and lows; intraday test, benchmark rebase
    signals.ts            crosses of those indicators, volume spikes, gaps and 20-day breakouts
    backtest.ts           trading each kind of signal on a chart, long only, against holding
    performance.ts        period returns, correlation and beta of daily moves, Sharpe ratio, signals' track record,
                          seasonality
    daily.ts              DAILY_RANGE, RECENT_BARS, recentSignals(), strength(), risk() (ATR and its stop), a list
                          row's figures (dailyStats())
    screener.ts           the screener's screens and its scan
    summary.ts            the technical summary's groups and rows
  data/                   3. everything that talks to Supabase
    supabase.ts           supabase-js client, scoped to the trade_lens schema (null if unconfigured)
    database.types.ts     types for db/schema.sql
    user-profile.ts       the signed-in user's name
    user-preferences.ts   the signed-in user's saved preferences
    watchlists.ts         own and curated watchlists, catalogue search, adding a provider's find
    annotations.ts        the signed-in user's notes and marked prices on an instrument
    market.ts             prices, stats and search through the market function, with a one-minute cache
  config/                 4. what the app offers
    chart-options.ts      chart ranges and studies: their labels, names, descriptions and groups
  state/                  4. what the user has chosen
    preferences.ts        saved theme, locale, chart defaults and summary sections (localStorage and the account),
                          with their change events
    url.ts                the open list and instrument in the URL and title
  components/             5. generic UI
    dom.ts                el() and svg() builders; button(), chip(), tint(), statusLine(), toggles(), fold(),
                          searchBox(), searchFilter(), typing(), PHONE; error messages
    dialog.ts             ask() in place of confirm() and prompt(); pagedDialog(), page(), menuItem() and
                          searchPage() for Settings and Help
    choice-menu.ts        a searchable popover list behind a button (Compare with, Settings' time zone)
    emblem.ts             emblem and wordmark
  charts/                 6. SVG charts
    shared.ts             geometry (W, LEFT, RIGHT, TOP) and helpers shared by the charts: ticks, paths, bars,
                          legend, the linked hover readout
    sparkline.ts          watchlist-row sparkline and move badge
    price.ts              price chart, with volume, candles, Bollinger Bands, levels, pivots, signals, events,
                          comparisons and marked prices
    overlays.ts           the lines over the price: moving averages, VWAP, Supertrend, SAR, Keltner, Donchian
    pointer.ts            the mouse's price tag, and the drag's measure and Fibonacci retracements
    panes.ts              the indicator panes: ADX, RSI, MACD, stochastic, ROC, RS line, %R, CCI, ATR,
                          volatility, drawdown, OBV, MFI, CMF, A/D
  features/               7. the screens; none imports another
    shared/
      compare-picker.ts   comparePicker(): a choice menu plus chips, up to three (Compare with, Settings' default comparisons)
    lists/                a watchlist's instruments, a view each
      quote-rows.ts       the rows and the view switch; fetches their prices and daily bars
      rows.ts             one row: built, then filled with its price, signal tag and relative strength
      shared.ts           RowStat (what every view is built from), the move columns, the instrument link
      returns.ts          Returns: the sortable table
      heatmap.ts          Heatmap: a tile per instrument for one period
      correlation.ts      Correlation: the matrix of daily moves
      calendar.ts         Calendar: earnings and ex-dividend dates
      breadth.ts          the breadth line
      csv.ts              Export CSV
    instrument/           the instrument panel
      panel.ts            its state and loading; the chart, range, Compare with, summary, risk and refresh
      below-chart.ts      the signal track record and backtest, and seasonality (fetched the first time it's on)
      quote.ts            the quote line: price, today's move, the market time and currency
      study-toggles.ts    the indicator toggles, folded under "Indicators"
      keys.ts             the chart's keys: 1 to 9 and 0 for ranges, c for candles
      tables.ts           range bars, stats grid, history, track record and backtest tables, technical summary, seasonality
      notes.ts            the notes card: the user's note and marked prices
    settings/             the Settings button and dialog, a section per menu row
      index.ts            the cog, the dialog and its menu
      shared.ts           Nav and Section (what each section gives the menu), the choice tile
      account.ts          the name
      locale.ts           time zone and date format
      theme.ts            the themes
      charts.ts           default range, comparisons, indicators and summary sections
    help.ts               the Help button and its dialog: the index strip, keyboard shortcuts, indicators
  app/                    7. the shell
    sign-in.ts            signed-out screen and its backdrop, the boot splash; signed-in top bar
    watchlists/           the signed-in workspace, putting the list views and the panel together
      index.ts            its state, loading, the URL, j and k, the quote rows and the panel; the Workspace's actions
      shared.ts           Workspace: what the parts below read and ask of index.ts
      rail.ts             the rail of lists, with Create
      list-view.ts        a list's head (Rename, Delete), its search and rows; curated lists read only
      screener-view.ts    the screener's view: scope and screen toggles, the scan's hits as rows
      instrument-search.ts  the search above a watchlist: catalogue, then the provider; Add
      ticker.ts           the index quotes strip across the top, with chevrons to page it
  supabase/               Supabase CLI workdir (Deno, not part of the Vite build)
    functions/
      market/index.ts     the market Edge Function: HTTP, validation, limits, caching, CORS
      _shared/market/
        types.ts          request, response and provider types, shared with the browser
        providers.ts      provider registry
        yahoo.ts          Yahoo Finance provider
db/                       Supabase SQL (section 3)
public/                   icon.svg, rendered PNG icons, manifest.webmanifest
scripts/smoke.ts          smoke tests for the pure code (section 9)
scripts/layers.ts         the layer check (section 9)
.github/workflows/        deploy-pages.yml: build and publish to GitHub Pages on pushes to main
```

### Dependency rules

- **The layers.** Imports follow the table above: only to earlier layers (and type-only imports of `data/`), never in a cycle.
- **The browser and the function** share exactly one file, `_shared/market/types.ts`, which is plain TypeScript with no Deno or DOM APIs. `tsconfig.json` excludes the rest of `src/supabase/functions`.
- **The browser never calls a data provider directly.** It goes through the market function.
- **Shared values are named once.** When more than one module relies on a value, it's defined in one place:

    | Value                                           | Defined in                | Used by                                                                              |
    | ----------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------ |
    | `MAX_INSTRUMENTS`, `QUOTE_TTL_MS`, `SEARCH_MAX` | `_shared/market/types.ts` | the function and the browser                                                         |
    | `WATCHLIST_NAME_MAX`                            | `data/watchlists.ts`      | matches the schema's CHECK                                                           |
    | `PROFILE_NAME_MAX`                              | `data/user-profile.ts`    | matches the schema's CHECK                                                           |
    | `NOTE_MAX`, `LEVELS_MAX`                        | `data/annotations.ts`     | match the schema's CHECKs                                                            |
    | `QUARTER_BARS`, `AHEAD_BARS`                    | `analysis/performance.ts` | relative strength, correlation, the track record                                     |
    | `DAILY_RANGE`, `RECENT_BARS`, `risk()`          | `analysis/daily.ts`       | the rows, the screener and the panel's summary and risk rows                         |
    | `SUMMARY_GROUPS`                                | `analysis/summary.ts`     | the summary's groups, Settings' checkboxes, the saved preference                     |
    | `benchmarkIn()`                                 | `state/preferences.ts`    | the rows' relative strength, the screener's leaders, the summary's benchmark         |
    | `COMPARE_CLASSES`                               | `config/chart-options.ts` | the chart's comparison lines, the picker's chips and their limit, the saved defaults |
    | `PERIODS` and the bands, `YEAR_BARS`            | `analysis/indicators.ts`  | the maths, the study and signal labels, annualising, beta                            |
    | `tint()`, `chip()`, `PHONE`                     | `components/dom.ts`       | the heatmap, correlation and seasonality tints; the comparison and price chips       |
    | `DAY_S`, `isIntraday()`                         | `analysis/indicators.ts`  | see below                                                                            |
    | `W`, `LEFT`, `RIGHT`, `TOP`                     | `charts/shared.ts`        | the price chart and its panes, so their time axes line up                            |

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
- **Text goes in with `textContent`**, never as HTML (`el()` in `components/dom.ts`).
- **Shared controls.** Build controls with the shared builders, which carry the shared styles in `components.css`, rather than styling one-offs:
    - `button(text, onClick, cls)` in `components/dom.ts`, where `cls` is `quiet` (the default), `primary`, `small`, `danger` or `back`;
    - `statusLine()` for a screen's live messages;
    - `toggles()` for a row of pressed/unpressed buttons (`.toggles`, `.small` for secondary rows);
    - `choiceMenu()` (`components/choice-menu.ts`) for a searchable choice;
    - `ask()` (`components/dialog.ts`) for confirmations and short forms.

    Text fields and selects share one look, and `.hint` is the line of help under a field or heading. Each widget lives with its kind rather than all in one module; a screen's stylesheet adds only layout (`.chart-card .toggles`, `.toggles.sort-bar`).

- **Type comes from the scale** in `theme.css`: `--text-xs`, `--text-sm`, `--text-md`, `--text-lg` for text and `--title-sm`, `--title`, `--title-lg` for titles. Every font-size is one of them, except the charts' SVG text, which is sized in viewBox units. The font is set once, on the body (`--font`), and controls inherit it.
- **Pop-ups use `ask()` or a styled `<dialog>`**, never `alert`, `confirm` or `prompt`.
- **Colours are CSS variables** in `theme.css` (section 8). Don't hard-code colours elsewhere.

### Start-up and sign-in

- **No configuration.** `data/supabase.ts` is `null` when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` aren't set, and the app shows a notice instead of failing.
- **The session** lives in localStorage and refreshes itself. Every request carries the user's token, which is what `auth.uid()` in the database policies reads.
- **Auth events.** `main.ts` listens to `onAuthStateChange`. It fires once with the stored session, then on every sign-in, sign-out and token refresh.
    - The page rebuilds only when the user changes, and the rebuild is deferred out of the callback, as supabase-js advises.
    - On sign-in, a boot splash (`bootSplash()` in `app/sign-in.ts`, the sign-in backdrop with one pip per stage) covers the start-up and names each stage as it begins: loading your settings (`syncPreferences`, before the workspace is built, so Settings and the charts open with the account's preferences), loading markets (the curated lists and the indices), loading your watchlists, fetching prices (the first rows' fill, capped at `PRICE_WAIT_MS`), and preparing your workspace (the web font, capped at `FONT_WAIT_MS`). The workspace builds underneath, and `mountWatchlists` resolves when it's ready; the splash then fades out (at once under `prefers-reduced-motion`).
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
    - The app uses `theme`, `chart-range`, `chart-studies` and `chart-compare` (up to three ids, comma-separated; a single id from before still reads), the same values it keeps in localStorage under `trade-lens:<name>`.
    - Timestamps are kept as for the profile.
- **`watchlist`**: a user's named group, with names unique per user. `user_id` defaults to `auth.uid()` and references `user_profile`, so deleting an account removes its watchlists.
- **`watchlist_item`**: an instrument in a user's watchlist. Removing an instrument from a list deletes only this row. Deleting the watchlist removes its items.
- **`user_annotation`**: one row per `(user_id, instrument_id)`, made the first time the user saves a note or marks a price.
    - `note` is up to 2,000 characters (`''` when empty); `price_levels` is a `NUMERIC[]` of up to 10 prices drawn on the instrument's chart.
    - It's never deleted by the user (an empty note and no prices clear it), and goes with the account or the instrument. Timestamps are kept as for the profile.
    - It's a new table, so `schema.sql` creates it on an existing database too; `migration.sql` doesn't change.

### Access

|                                                   | anon                                         | signed-in user                           | service role                                        |
| ------------------------------------------------- | -------------------------------------------- | ---------------------------------------- | --------------------------------------------------- |
| `instrument`                                      | read (with `supabase-anon.sql`)              | read, add                                | everything                                          |
| `catalogue_watchlist`, `catalogue_watchlist_item` | read active lists (with `supabase-anon.sql`) | read active lists                        | everything                                          |
| `user_profile`                                    | none                                         | own row: read, set the name              | everything (but the timestamps stay the database's) |
| `user_preference`                                 | none                                         | own rows: read, set a value              | everything (but the timestamps stay the database's) |
| `watchlist`                                       | none                                         | own rows: read, create, rename, delete   | everything                                          |
| `watchlist_item`                                  | none                                         | own watchlists' items: read, add, remove | everything                                          |
| `user_annotation`                                 | none                                         | own rows: read, add, set note and prices | everything (but the timestamps stay the database's) |

- **Refused writes.** A write the policies refuse fails with error `42501` on insert. Updates and deletes of other users' rows succeed with 0 rows.
- **No moves.** Items have no update grant, so they can't be moved between watchlists.
- **Profiles.** A signed-in user can't delete a profile, give it to another user, or set its timestamps.
- **No upsert for preferences or annotations.** `user_preference` grants `UPDATE (preference_value)` only, and `user_annotation` `UPDATE (note, price_levels)`. PostgREST's upsert also sets the key columns in its `ON CONFLICT DO UPDATE`, so it's refused. `savePreference` and `saveAnnotation` update first, then insert if nothing was updated.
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

- **`{ instruments: InstrumentRef[], range? }`** (at most `MAX_INSTRUMENTS`, 50). Returns today's quote and the series for `range` (default 1d) for each, or `null` where the source has nothing. The watchlist rows use it twice: 1d for the prices and sparklines, and `DAILY_RANGE` (1y) once per list (with the benchmark index) for the signal tags, relative strength, period returns, breadth and correlation. The screener and the panel's risk rows use the 1y request too, so it's often cached. Series carry `o`, `h` and `l` (open, high, low) for candles and gaps, and `events` (dividends with their amount, splits with their ratio). A function deployed before these were added leaves them out: the chart then draws its line, and finds no gaps or events. The index ticker uses a 1d request for the catalogue's first 12 indices. A function deployed before `range` was accepted ignores it and answers with 1-day series; the rows then skip the tags rather than read signals off intraday bars.
- **`{ instrument: InstrumentRef, range }`**. Returns today's quote, the series for `range` (1d, 5d, 1mo, 6mo, ytd, 1y, 5y, max) and stats, including the next earnings date (`earningsDate`, left out by an older function). The instrument panel uses it, for the instrument and each comparison.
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

| Endpoint                   | Used for                                    | Needs                                                                        |
| -------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------- |
| `v8/finance/chart`         | quotes and series, with `events=div\|split` | nothing                                                                      |
| `v10/finance/quoteSummary` | stats, with `calendarEvents` for earnings   | a session cookie and crumb, refreshed every 30 minutes or after a 401 or 403 |
| `v1/finance/search`        | search                                      | nothing                                                                      |

Each range maps to a bar interval (`INTERVAL`: 5-minute bars for 1D, daily from 6M to 3Y, weekly for 5Y, monthly for MAX). Yahoo's chart has no `3y` range, so 3Y asks for the last three years by `period1` and `period2` instead. It looks instruments up by `symbol_alt`, falling back to `symbol`. Symbols must match `^[A-Z0-9^.=-]{1,20}$`. Every field of Yahoo's unversioned payloads is read through small type-checking helpers (`obj`, `arr`, `str`, `num`).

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
| ATR             | Wilder's average true range, 14 bars: each bar's high to low, stretched to the close before when it gapped                                                                             |
| Levels          | support and resistance: swing highs and lows (beyond the 5 bars either side) within 1.5% of each other make a level, at least 2 of them, the most touched first                        |
| SMA 200         | the long-term average: a list's breadth, the technical summary, and on the chart for daily bars (more than 200 a year)                                                                 |
| VWAP            | the volume-weighted average of each bar's (high + low + close) / 3 so far; on the 1D chart only                                                                                        |
| Drawdown        | each close's distance below the highest close so far, in percent                                                                                                                       |
| Pivots          | from the last full session before the latest (by UTC day): P = (high + low + close) / 3, R1 = 2P − low, S1 = 2P − high; none on 1D, which has no session before                        |
| Heikin-Ashi     | close = (open + high + low + close) / 4, open = the midpoint of the bar before's body (the first bar's own), high and low stretched to cover both; the readout keeps the real prices   |

The rest, by group (the chart's labels in brackets). Wilder's averages (RSI, ATR, ADX) and EMAs share one smoothing, `smooth()`, seeded with the first n values' mean; true range and typical price are each worked out in one place.

- **Trend.** EMA 20 and 50. Supertrend (10, 3): a line 3 ATRs from the bar's midpoint that only moves with the trend and flips side when a close crosses it. Parabolic SAR (stop and reverse; 0.02 to 0.2), Wilder's. ADX 14 with +DI and −DI, Wilder's; the pane marks 25.
- **Momentum.** Stochastic 14, 3 (%K and its 3-bar average %D; guides at 20 and 80). Rate of change 12, in percent. The RS line: the close against the first comparison rebased onto it (`rebase()`), as the percent gap, 0 where both start; without a comparison its pane says to pick one. Williams %R 14 (−80, −20). CCI 20, with Lambert's 0.015 (±100).
- **Volatility.** Keltner channels: EMA 20 ± 2 ATR 10. Donchian channels: the 20-bar high and low. ATR 14 as a pane.
- **Volume.** On-balance volume; money flow index 14 (20, 80); Chaikin money flow 20; the accumulation/distribution line. Over bars with no volume (indices, FX), their panes say so.

`npm run smoke` (`scripts/smoke.ts`) checks them against StockCharts' worked RSI example (70.53) and cases with known answers: flat and steadily rising prices, steady rises and falls, closes at the bar's high or low, a rise then a fall for one Supertrend flip and one SAR flip.

`src/analysis/signals.ts` finds signals: bars where something crossed, each with the way it went (up or down). They describe what happened, not what will; nothing is labelled bullish or bearish.

- **Moving averages:** SMA 20 crossing SMA 50. Up is a golden cross, down a death cross.
- **MACD** crossing its signal line, and crossing zero (EMA 12 crossing EMA 26; code `MACD 0`).
- **200-bar average:** a close crossing SMA 200 (`200`).
- **Trends starting:** ADX rising through 25 (`ADX_TREND`); up or down is whichever of +DI and −DI leads (`ADX`).
- **RSI** going above 70 (overbought) or below 30 (oversold). Coming back out isn't a signal.
- **Bollinger Bands:** a close going above the upper band or below the lower one. Coming back inside isn't a signal.
- **Volume** at least 2× its average over the 20 bars before. Up or down is judged by that bar's close against the one before.
- **Breakouts:** a close above the highest close of the 20 bars before, or below the lowest (`PERIODS.breakout`; code `20D`).
- **Supertrend** changing side (`ST`).
- **Stochastic:** %K crossing %D upward under 20, or downward over 80 (`Stoch`).
- **RSI divergence:** a higher swing high in the closes on a lower RSI, or a lower low on a higher RSI, against the swing before within 60 bars (`Div`). A swing is beyond 3 closes either side, so the signal is dated 3 bars after it, the first bar it's known on.
- **Bollinger squeeze:** the bands' width (over the middle band) narrower than at any of the 126 bars before (`SQUEEZE_BARS`, six months), once per squeeze; a squeeze lasts until they're twice that wide. Up or down is the close against the middle band (`Sqz`).
- **Gaps:** an open at least 1% (`GAP_MIN`) above the bar before's high, or below its low. Only where the source sends opens, highs and lows; with closes alone (`points()` fills them in) there would be false gaps.

A cross needs the two sides to have differed before: a line that sits exactly on the other, then leaves it, doesn't count. These were checked against series with known answers: a slide then a rally gives one golden cross; a rise then a fall gives RSI into overbought once and no signal on the way back. They're in `scripts/smoke.ts`.

`src/analysis/performance.ts` works over daily bars:

- **`periodReturn()`**: the move from the last close at or before the period's start (1W, 1M, 3M, 1Y back by the calendar; YTD from last year's last close) to the latest. Bars may start up to 7 days after the period's start, as a 1y range does; otherwise it's null.
- **`correlation()`**: Pearson correlation of two instruments' daily moves over their last 63 shared days, matched by UTC day; null under 20.
- **`trackRecord()`**: for each kind and direction of signal, the move 20 bars (`AHEAD_BARS`) after each one that far back: how many, the median and the share that ended higher. Over the chart's bars only; the panel says it isn't a forecast.
- **`beta()`**: the slope of an instrument's daily moves on the benchmark's over their last 252 shared days (`YEAR_BARS`), matched by UTC day like `correlation()`.
- **`sharpe()`**: the average of the last 252 daily moves over their standard deviation, × √252. It leaves out the risk-free rate, so it reads a little high when rates are.
- **`seasonality()`**: from monthly bars (the MAX range), each calendar month's average move, the share of years it ended higher and how many years; the last bar is left out, as it's the month so far.

These and the new indicators were checked against cases with known answers (a steady rise for the returns, a wave and its mirror for correlation, constant-width bars for ATR, a sawtooth for levels, a made-up gap), in `scripts/smoke.ts`.

`rebase()` puts an index onto the instrument's first close. Each bar takes the index's latest close at or before it, matched by UTC day for daily and longer bars, since markets open at different hours.

## 7. Rendering

Charts are plain SVG built with `svg()` (`charts/`). They're coloured by `--chart-up` and `--chart-down`; indicator lines use `--study-a`, `--study-b` and `--study-c`, which keep clear of amber, green and red, and the second and third comparisons `--compare-b` and `--compare-c` (the first is `--text`).

- **Sparkline.** Each watchlist row has one: today's closes, with a dotted line at the previous close.
- **Price chart.** Closes with a faded area, or candlesticks (the **Candles** toggle: a wick from low to high and a body from open to close, green where it closed at or above the open; **Heikin-Ashi** draws its own bars the same way), with price gridlines and time labels suited to the range.
    - **Elements.** Bars (candle bodies, volume, the MACD histogram) are one `<path>` per colour (`barPaths()` in `charts/shared.ts`), wicks one path per colour and SAR's dots one path of round-capped zero-length segments. A 5Y candle chart is a handful of elements, not thousands.
    - **Log scale.** The **Log scale** toggle maps prices through their logarithm, so equal moves in percent get equal heights, which suits 5Y and MAX. Its gridlines are spread evenly on that scale at two significant figures (`logTicks()` in `charts/shared.ts`). It needs every value above zero, and draws linear otherwise.
    - **Colour.** Over 1D the line is coloured by the move since yesterday's close; over any other range, by the move across the range.
    - **Price labels.** They sit in the left margin (`LEFT`, 64 px of an 800-unit-wide chart) in 12 px type, right-aligned. They show only as many decimals as the gridline step needs, up to 4. So a chart in the thousands reads "¥3,500" and a penny stock "$0.125".
    - **Studies.** Volume bars, the moving averages, Supertrend (in `--mark-up` or `--mark-down` by its side), parabolic SAR (dots), and Bollinger, Keltner and Donchian bands are drawn on the chart when switched on, with a legend in the top left. Each overlay is an `Overlay` (one key, one or more lines) from `charts/overlays.ts`, so the legend, the hover readout and the scale handle them alike.
    - **Support & resistance.** The three most touched levels from the chart's own swings, as dashed lines labelled with their price and touches.
    - **Pivots.** P, R1 and S1 as dotted `--study-c` lines, labelled like the levels.
    - **Marked prices.** The user's prices (`features/instrument/notes.ts`) as dotted lines labelled "Yours". Their labels are placed first; a level's label that would overlap one is left off. Lines outside the chart's scale aren't drawn, so a far-off price doesn't squash the chart.
    - **Dividends.** A D (dividend) or S (split) above the plot's bottom on the bar of the event, with the amount or ratio in the hover readout.
    - **VWAP and SMA 200.** With Moving averages on, SMA 200 joins on daily bars and VWAP on 1D, both dashed in `--muted`.
    - **Panes.** ADX, RSI, MACD, the stochastic, ROC, the RS line, %R, CCI, ATR, volatility, drawdown, OBV, MFI, CMF and A/D each get a pane underneath (`PANE_STUDIES`), with the same side margins so the time axes line up.
- **Signals.** With Signals on, each signal is a triangle at its bar: ▲ under the line for an upward cross, ▼ over it for a downward one. They use `--mark-up` and `--mark-down`, a green and a red that differ from the price line's, outlined in the panel colour so they show on it.
- **Hover.** Hovering over the price chart or a pane (or dragging sideways on a phone) marks the nearest bar with a dashed line and a dot on each line. Its values show in the top-right corner, coloured and ordered like the legend:
    - **Dates.** The readout starts with the date in the user's date format (`chartDate` in `lib/format.ts`; Settings > Locale, the `date-format` preference: DD MMM YYYY by default, or DD MMM YY, YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY or MMM DD, YYYY; English months whatever the locale), with the time added for intraday bars. The 1M, 6M and YTD axes show the day and month in the same order (`dayMonth()`). A daily bar's date is the exchange's day; times are 24-hour `HH:MM` in UTC everywhere (the readout, the 1D axis and the intraday history). The quote's "As of" and "Closed:" time is the exception: the exchange's clock as is, then the user's time zone in brackets (`marketTime()`, "14 Dec 2026 16:00 EST (21:00 UTC)"; Settings > Locale: the `timezone` preference, an IANA name, UTC by default). Zones are named by abbreviation, never an offset (`zoneName()`): `ZONE_NAMES` (in name order, with older aliases such as Europe/Kiev beside Europe/Kyiv) holds each exchange and main market zone's standard and summer names, as Intl names only a few and differently by browser, and summer time is when the zone is ahead of the lesser of its January and July offsets. A zone outside the table shows its city, and the date beside a time is the UTC date. Every date in the app uses the user's format (`date()` wraps it for one-off dates). `format.ts` reads no preferences: `preferences.ts` hands it the format (`setDateFormat()`) when it loads, after sign-in and on a change, and a change to the format or time zone fires `LOCALE_CHANGED`, on which the instrument panel redraws its quote line, stats, chart and tables, and the quote rows their views and signal tags' tooltips.
    - **Price chart values:** the close, the Bollinger Bands (upper / mid / lower) and the moving averages. Over 1D it also shows the previous close.
    - **Pane values:** the pane's lines.
    - **Signals and warm-up.** A second line names any signal on the bar. Values still warming up show "—".
    - **Code.** `hoverReadout` in `charts/shared.ts` draws the readout for every chart. `linkHover` measures the pointer once per move and passes its x (in viewBox units) to every chart in the panel, so the price chart and its panes mark the same bar together without each forcing a layout. A chart redraws its readout only when the bar changes, and charts that replace them (a study toggled, a refresh) are sent the last position, so the readout stays put.
- **Comparisons.** "Compare with" draws up to three instruments (`COMPARE_CLASSES`) on the price chart as dashed lines, each rebased to the instrument's first close.
    - On one axis, the gap between the lines is the relative performance, and the hover readout gives each move since the start.
    - Each is fetched once per range, and again on each refresh; one that fails is left off the chart.
    - While comparing, the price labels read in percent from the first close, since every line shares that start.
- **Pointer tools.** With a mouse only (`pointerType === "mouse"`; touch keeps drag-to-read), `pointerTools()` in `charts/pointer.ts` tags the price axis with the level under the pointer and its distance from the latest close, and a drag shades the span and labels its move, bars and days, coloured by direction, with the move's 38.2%, 50% and 61.8% retracements across it.

## 8. UI

- **Screens.**
    - **Signed out:** the splash (`app/sign-in.ts`) with the title and the email and password sign-in centred on it. The backdrop is a candlestick chart drawn as SVG from a seeded random walk (`rng` in `lib/math.ts`), so it's the same every load and needs no image file.
    - **Signed in:** a top bar (wordmark, then Help, the Settings cog and Sign out on the right) and a rail down the side with two groups. Above the rail and the list, a strip of index quotes (`app/watchlists/ticker.ts`) shows each index's price, day's move and a dot for whether its market is open, refreshed with the rows. Its scrollbar is hidden, so ‹ and › buttons over its ends page it by 80% of its width, each shown only while there's more that way (on scroll and a `ResizeObserver`). **Watchlists** holds the user's own lists, with **Create** at the bottom; **Screens** holds the **Screener**; **Market lists** holds the curated ones, in their `sort_order`. Under 760 px the rail becomes a tab strip.
    - **Lists.** A user's list shows the search box and **Rename** and **Delete** above its quote rows. A market list is read only: no search, no actions and no **×** on its rows.
- **Quote rows.** `features/lists/quote-rows.ts` lays them out and fetches for them; `rows.ts` builds and fills each one, and `dailyStats()` in `analysis/daily.ts` works out its figures. Each row shows the symbol and name, today's sparkline, the price and the day's move. Prices refresh every minute while the tab is visible.
    - **Views.** A bar above the list switches between **Quotes** (the rows), **Returns**, **Heatmap**, **Correlation** and **Calendar**, a file each in `features/lists/`, built from the `RowStat` type in `features/lists/shared.ts`. The quote rows stay one element across views, so they keep filling; the other views are rebuilt from each row's `RowStat` (price, move, period returns, relative strength, daily bars, latest signal) after each fill. The view, the returns table's sort and the heatmap's period hold for the session, across lists.
    - **Returns.** 1D (from the quote) and 1W to 1Y (`periodReturn()`), then the distance from the 52-week high, relative volume (the last bar's against the 20 before), relative strength and the 14-day ATR as a share of the price; sorted by a column's heading button (`aria-sort`); the symbol column stays put when it scrolls sideways. The CSV has the same columns.
    - **Heatmap.** A tile per instrument, biggest gain first, tinted with `color-mix()` of `--up` or `--down` by the move's size against `HEAT_FULL` for the period (3% for a day, 40% for a year).
    - **Correlation.** A matrix of the first 12 instruments with daily bars, tinted `--study-a` for moving together and `--study-b` for apart.
    - **Calendar.** Each instrument's next earnings date, ex-dividend date and dividend yield, soonest earnings first (`calendarTable()`). They come from the detail request's `stats`, fetched once per list when the view first opens, `EVENT_FETCHES` (4) at a time; a failed one shows dashes. Yahoo's ex-dividend date may be the latest, already past.
    - **Breadth.** A line under the bar: how many are up today and above their 50- and 200-day averages.
    - **Export CSV.** The list's stats as a CSV download. Text starting `=`, `+`, `-`, `@`, tab or CR gets a leading `'`, so a spreadsheet doesn't run it as a formula.
    - **Keys.** Outside a text field, `/` focuses the search, and `j` and `k` open the next and previous instrument in the current view and order (`button[data-id]` in `.list-body`). The panel adds `1` to `9` and `0` (the number row) for the ten ranges and `c` for candles, while no dialog is open. Every shortcut is listed in the Help dialog (`SHORTCUTS` in `features/help.ts`); a new one goes there too.
    - **Ticks.** After a refresh, a price that moved flashes green or red (`tick-up`, `tick-down`), except under `prefers-reduced-motion`.
    - **Sort.** A bar above the rows sorts them by list order, top gainers or top losers (the day's move), or strongest (relative strength); rows without a value go last. The choice holds for the session, across lists, and is re-applied after each refresh; the focused row keeps its focus.
    - **Signal tags.** A row with a signal in its last five daily bars gets a tag after the symbol: the latest signal's code and an arrow (`BB▼`, `MA▲`). The tooltip lists every one of them with its date, and screen readers get the latest in words. The tags are worked out once per list, as daily signals change once a day.
    - **Relative strength.** Under the move, each row shows its move over the last 63 daily bars (about three months) against the benchmark's over the same days, as a percentage ahead or behind: `(1 + instrument move) / (1 + benchmark move) - 1`, with the benchmark matched by day as in `rebase()`. The benchmark is the first of Settings' default comparisons, else the S&P 500 (`SPX`) if the catalogue has it; the index itself gets none.
- **Screener.** A read-only screen (`?list=signals`) of every instrument in the user's own watchlists (and, with **Curated lists too**, the market lists), each once, with a signal in its last `RECENT_BARS` (5) daily bars or a price within 2% (`NEAR_52W`) of its 52-week high or low, or relative strength in the top quarter (`LEADER_SHARE`) and ahead of the benchmark, the latest signal first. Toggles above it pick screens (each signal kind, near a 52-week high, near a 52-week low, leaders); with none on it shows every hit, and the choice holds for the session. It's worked out when the screen opens (`scan()` in `analysis/screener.ts`, run by `app/watchlists/screener-view.ts`, through `recentSignals()` in `analysis/daily.ts`, which the row tags use too), and again after any change to the lists. Its rows are ordinary quote rows, so they carry the tags, relative strength and the instrument panel.
- **Instrument panel.** `features/instrument/panel.ts`. Choosing a row opens the panel beside the rows, or in their place at 1180 px and under.
    - **Contents.** The panel shows the price and move, a chart with range buttons and study toggles, range bars (where the price sits between the day's and the 52-week low and high, `rangeBars()` in `features/instrument/tables.ts`) and the stats the source has, in one list that flows down up to three balanced columns (CSS `columns` on `.facts`), so a narrow panel never leaves a short column. The History toggle adds a table of the range's bars, newest first: close, change and volume.
    - **Study groups.** The toggles come in compact labelled rows from `STUDY_GROUPS` in `config/chart-options.ts`: Chart (style, marks and tables), Trend, Momentum, Volatility, and Volume. Each study there has a short label (the toggle), a full name (its tooltip, and the search in Settings and Help) and a line on what it shows (Help). A new study goes in its group there; Settings' groups and the flat list the saved preferences use are derived from it. Each row's name sits in a column to its left, narrower and with tighter buttons where the chart card is under 30rem (a container query). The rows fold under an **Indicators** title that lists what's on (`fold()`), folded at first on a phone (760 px and under) and open elsewhere; a choice holds for the session.
    - **Technical summary.** Under the chart, from the daily bars whatever the chart's range (`summaryRows()` in `analysis/summary.ts` works the rows out, `summaryCard()` draws them), in `<details>` groups named as the indicator menus (which groups start open is the `summary-open` preference, Settings > Charts, by title from `SUMMARY_GROUPS` in `analysis/summary.ts`, Performance to start with; the summary itself (`SUMMARY_TITLE`) starts open with any of them and folded with none; the panel keeps its own copy, so folding on a chart lasts while it's open, and `SUMMARY_CHANGED` replaces it and rebuilds the card). Performance: the `PERIOD_LABELS` returns, the distance from the 52-week high and low, the Sharpe ratio over a year and, with a benchmark, the 3-month relative strength (`strength()`), beta over a year and correlation over three months. Trend: the price against its 50- and 200-day averages, Supertrend's direction, ADX (trending at `ADX_TREND`, its way from +DI against −DI) and the chart's latest signal with its age. Momentum: RSI, stochastic %K with their zones, MACD against its signal, ROC. Volatility: volatility (20 days, annualised), ATR as a share of the price, where the close sits against the Bollinger Bands (squeezed when at their narrowest in `SQUEEZE_BARS`), the largest drop over a year. Volume, left out where there's no volume: the last volume against its 20-day average, MFI with its zone, and CMF. The price summary (range bars and stats) is a `<details>` open by default.
    - **Seasonality.** The Seasonality toggle fetches the MAX range once per panel and tabulates `seasonality()`, tinted by each month's average move (`seasonTable()`).
    - **Track record.** With Signals on, a table under the chart of each kind of signal on it: how often, the median move 20 bars later and how often it ended higher (`trackTable()`).
    - **Backtest.** Under it, each kind of signal traded long (`backtest()` in `analysis/backtest.ts`, `backtestTable()`): buy at the open after an up signal, sell at the open after the next down one, `TRADE_COST` (0.1%) each way, one position at a time, an open one valued at the last close. Per kind: trades, the share won, the average trade, the total return, the largest drop of its equity and the share of bars held, with buy-and-hold over the same bars in the note. No slippage, dividends or shorting.
    - **Risk.** The stats end with one full-width line: the 14-day average true range, it as a share of the price, and a stop 2 ATRs under the last close (`STOP_ATR`), from the daily bars whatever the chart's range. `.stats` is a size container, so the line stacks when the panel (not the viewport) is under 40rem.
    - **Notes.** `features/instrument/notes.ts`: the user's note, saved 800 ms after typing stops and on blur, and marked prices (up to 10), added with **Mark price** and removed with ×, each saved at once to `user_annotation`. The chart redraws with them.
    - **Refresh.** An open panel refreshes its quote and chart every minute, quietly: the chart isn't dimmed, and a failed refresh leaves the last prices up.
- **Compare with.** `choiceMenu()` in `components/choice-menu.ts` is a button styled like **Rename** that opens a popover list, following the ARIA combobox and listbox pattern. On the chart it offers the catalogue's indices, then the list's other instruments; a pick adds a chip (keyed by its line's colour, with × to remove it), and the button turns to "Add…" and is disabled at three. That menu and its chips are `comparePicker()` (`features/shared/compare-picker.ts`), which Settings > Charts uses too for the default comparisons, over the catalogue's indices. Its search box, like every search field (the watchlist's instrument search, the indicator search pages), is a `searchBox()` (`components/dom.ts`): the input with a magnifying glass inside its start and, while there's text, a × at its end that clears it (firing `input`, so the matches follow) and puts the caret back; the browser's own × on `type=search` is hidden. Its matches list those at a word's start first, each group in list order, so "est" finds "America/New_York (EST/EDT)" before "America/Creston".
    - **The popover.** The list is a native `popover`, so light dismiss and Escape come from the browser. It opens below the button, or above when there's more room, and follows it on scroll and resize, clamped to the visible area (`visualViewport`). With a mouse it closes when the button scrolls out of view. On touch (`pointer: coarse`) it never closes by itself and doesn't focus the search box on opening, because the on-screen keyboard resizes the view and covers the button.
    - **Keyboard.** Typing a letter on the button opens the list and starts the search. Text in the search field filters the indices by symbol or name. ↑ and ↓ move the active option (`aria-activedescendant`), Enter picks it, and Tab closes the list.
    - **Default.** A chart opens compared with the default indices from Settings > Charts (`chart-compare`, in order; `savedCompares()`); choices on the chart are for that view only.
- **Settings.** `features/settings/` is a `pagedDialog()` (`components/dialog.ts`): a native `<dialog>` of pages, one shown at a time, back on the menu when it closes. Each menu row is a `Section` (`features/settings/shared.ts`) in its own file: its row, its pages, a `summarise()` for the row's value and, for those kept in the account, a `refresh()` run each time Settings opens; `index.ts` only builds the menu from them. A new setting goes in its section's file, or a new section in a new file. `showModal()` traps focus, closes on Escape and returns focus to the cog.
    - **Menu.** It shows who is signed in (name and email) and a row for each page with its current value: **Account** (the name, or "Add your name"), **Locale** (the time zone, e.g. "America/New_York (EST/EDT)": UTC and the zones in `ZONE_NAMES` only (`namedZone()`), so every one has an abbreviation; a saved zone from outside them stays listed), **Theme** (its name) and **Charts** (the default range, style and indicators, and comparison, e.g. "1Y · Candles, Volume · vs UKX").
    - **Changes apply at once.** Each save in `state/preferences.ts` fires an event on `window` that what's open follows (with its lifetime's `AbortSignal`, or, for the quote rows, until they leave the page): `STUDIES_CHANGED` (the panel's indicators), `RANGE_CHANGED` (the panel's range), `COMPARE_CHANGED` (the panel's comparisons and summary benchmark, the rows' relative strength and the screener's leaders), `SUMMARY_CHANGED` (the technical summary's open groups) and `LOCALE_CHANGED` (time zone or date format: the panel's quote line, stats, chart and tables, and the rows' views and tag tooltips). The theme needs none: everything takes its colours from CSS variables.
    - **Navigation.** Choosing a row shows its page and focuses its heading. "← Settings" goes back and focuses the row again. Closing the dialog leaves it on the menu for next time.
    - **Account.** The Account page edits the name in place and saves it to the profile. The profile is read each time Settings opens.
    - **Charts.** The default range and comparisons, which of the technical summary's groups start open (checkboxes), and the default style and indicators as a menu: **Search indicators**, then a row per group showing what's on in it, each opening a page of its checkboxes (`INDICATOR_GROUPS`). The search page filters every indicator as you type (`searchFilter()` in `components/dom.ts`), by its label, full name or group, marking the match in its name; a study's checkboxes on the two pages stay in step.
- **Preferences.** `state/preferences.ts` saves each preference in localStorage and, while signed in, to `user_preference`.
    - **At sign-in**, the account's values replace this device's, and any the account lacks are copied up from this device.
    - **After that**, each change is written to both; if the account write fails, the change still holds on this device.
    - **No flash.** An inline script in `index.html` applies the theme before first paint, so a light page never flashes dark.
    - **Defaults.** The range defaults to 1Y and the indicators to volume only. A chart's own toggles change only that view.
    - **Live updates.** Changing the defaults redraws an open chart straight away: Settings fires `trade-lens:studies-changed` on `window`, and the open panel listens for it until it closes.
- **URL.** `state/url.ts` keeps the open list and instrument in the query string, so they can be bookmarked: `?list=<key>&symbol=<SYMBOL:EXCHANGE>`.
    - **List keys.** The key is a user list's id or a market list's slug (`listKey()`). `venue()` in `lib/format.ts` builds the symbol part.
    - **Title.** The page title follows the URL ("US Tech – Trade Lens"), and with an instrument open, its price and move too ("AVGO $327.89 +0.21% – US Tech – Trade Lens"), updated with each refresh (`setTitle()`).
    - **Why a query string.** It's a query string, not a path, because GitHub Pages has no fallback to `index.html` for deeper paths.
    - **History.** Choosing a list or an instrument, or closing the panel, adds a history entry, so Back and Forward step through them (and Back closes the panel on a phone). Corrections, such as a renamed or deleted list, replace the entry instead.
    - **Opening a URL.** On start-up, and after signing in from a bookmark, the view opens what the URL names. A list the user can't see falls back to their first list, and an instrument not in the list opens no panel.
- **Theme.** All colours are CSS variables in `src/styles/theme.css`: Dark on `:root, [data-theme="dark"]`, and each other theme under its own `[data-theme="…"]` block. Dark is the default.
    - **Themes.** Dark, Light, Terminal (black and orange), Midnight (deep blue, teal and coral), Paper (warm light) and High contrast (black and yellow). `THEMES` in `state/preferences.ts` lists them, and `THEME_LABELS` in `features/settings/theme.ts` names them. **System** isn't a block in `theme.css`: `shownTheme()` resolves it to Dark or Light from `prefers-color-scheme` (as does `index.html`'s before-paint script), and `paintTheme()` repaints when the device switches.
    - **Every theme defines every variable.** Selectors aren't scoped to `:root`, so a Settings swatch (`span.swatch[data-theme=…]`) draws a theme's panel, accent, up and down colours in place.
    - **Adding a theme.** Add its block to `theme.css`, its name to `THEMES` and `THEME_LABELS`, and its page colour to the `inks` map in `index.html`'s before-paint script.
    - Dark's surfaces are navy-slate, with one amber accent (`--signal`) for actions; each theme picks its own accent.
    - Green and red are kept for direction: price moves (`--up`, `--down`) and signal markers (`--mark-up`, `--mark-down`).
    - Focus rings use `--focus`, which darkens in the light theme so it stays visible on white.
    - Type is IBM Plex Sans (Google Fonts) with tabular numerals, at the sizes of the type scale (section 2, Conventions): titles at weight 600, controls at 500, text at 400.
- **Emblem and icons.** The emblem is a lens over three candlesticks in an uptrend. `components/emblem.ts` draws it inline, coloured by the theme. `public/icon.svg` is the same mark with fixed colours on a navy tile.
    - `apple-touch-icon.png` (180 px), `icon-192.png` and `icon-512.png` are rendered from `icon.svg`, and must be re-rendered when it changes.
    - `manifest.webmanifest` lists them.
- **Accessibility.**
    - Plain buttons, forms and labels.
    - Status messages in `role="status"` regions.
    - Focus returns to the list after re-renders.
    - Visible focus rings.
    - Keyboard support in every control.
    - The splash's price line doesn't animate under `prefers-reduced-motion`.
- **Help.** `features/help.ts` is a `pagedDialog()` like Settings, opened by the question mark beside the cog. Its menu opens with what the index strip shows (**Market indices**), then two pages:
    - **Keyboard shortcuts**, in groups (anywhere, on the chart, in a menu) and what the mouse does on the chart, with the keys in `<kbd>`.
    - **Chart indicators**, laid out like Settings' Charts: **Search indicators** (by name, group or words in the description, with the match marked) and a page per group (`STUDY_GROUPS`) giving each indicator's full name and what it shows.
- **Dialogs.** `ask()` in `components/dialog.ts` covers confirmations and short forms (Delete and Rename). It's a native `<dialog>`, styled by `.dialog` like Settings, with a title, an optional message and any number of required text fields. It resolves to the trimmed field values in order (`[]` for a plain confirmation), or to `null` on Cancel, Escape or a click on the backdrop.

## 9. Checks and tooling

| Command                                           | What it does                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `npm run dev`                                     | dev server on <http://localhost:5392/trade-lens/>                                           |
| `npm run typecheck`                               | `tsc --noEmit`                                                                              |
| `npm run build`                                   | typecheck, then a static site in `dist/`                                                    |
| `npm run preview`                                 | serve `dist/` on the same port                                                              |
| `npm run format`                                  | Prettier                                                                                    |
| `npm run functions:check`                         | `deno check` the market function                                                            |
| `npm run smoke`                                   | smoke tests (`scripts/smoke.ts`, run by Deno)                                               |
| `npm run layers`                                  | the layer check (`scripts/layers.ts`, run by Deno, read-only)                               |
| `npm run functions:deploy -- --project-ref <ref>` | deploy it (`supabase --workdir src`, since the CLI's `supabase/` folder lives under `src/`) |

Deno and the Supabase CLI are devDependencies, so neither needs a global install.

`npm run smoke` checks the pure code (`lib/` and `analysis/`): the indicator, performance and signal maths against worked values (RSI on Wilder's sample data, for one), the backtest, relative strength, a list row's figures, the screener's scan and the technical summary's rows, the number and date formats, and that the chart option tables agree with each other and with the market function's ranges. Add a check there when you change that code. It doesn't type-check (`tsc` covers `src/`) and it has no DOM.

`npm run layers` checks the architecture (section 2): every import in `src/` (but the Edge Functions) follows the layers table, with type-only imports of `data/` allowed anywhere; features don't import each other (but `features/shared/`); there are no import cycles; and `lib/` and `analysis/` use no browser, storage, network or timer API (`window`, `document`, `localStorage`, `fetch`, `setTimeout` and the like, outside comments and strings). It lists each break and exits non-zero. A new layer, or a change to what one may import, goes in its `ALLOWED` table and in the layers table in section 2 and `AGENTS.md` together.

There's no browser test suite yet. Two parts have been tested against stand-ins, but those harnesses aren't in the repo:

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
    - **A new chart style or scale** (like Candles and Log scale): add it to `Study` and `STUDY_GROUPS` in `config/chart-options.ts`, which gives it a toggle and a Settings default, then handle it in `charts/price.ts`.
    - **A new indicator:** add the maths to `analysis/indicators.ts` (and a signal to `signals.ts` if it has one), its label and toggle to `config/chart-options.ts`, then draw it in `charts/price.ts` (an overlay line in `overlays.ts`) or a pane in `panes.ts`, and add a check to `scripts/smoke.ts`.
    - **A new preference:** add its name to `state/preferences.ts` (and to `SYNCED` if it should follow the account). The database needs no change.
    - **A new market list:** add it to the catalogue lists in `db/seed.sql`, with members as `SYMBOL` or `SYMBOL:EXCHANGE` where a symbol is listed on more than one venue.
    - **A new provider:** see section 5.
    - **A schema change:** see section 3.
- **Docs:** when a change makes any of this out of date, update it in the same change. `README.md` stays user-facing.
- **Never commit secrets.** `.env.local` is ignored; only the anon key goes in the browser.
