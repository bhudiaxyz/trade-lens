# Trade Lens: design

Technical design and contributor notes for Trade Lens. `README.md` stays user-facing; technical detail goes here.

## Contents

- [Trade Lens: design](#trade-lens-design)
  - [Contents](#contents)
  - [1. Goals](#1-goals)
  - [2. Architecture](#2-architecture)
    - [Supabase setup](#supabase-setup)
  - [3. Data](#3-data)
    - [Profiles and watchlists (Supabase)](#profiles-and-watchlists-supabase)
    - [Market data](#market-data)
  - [4. Analysis and signals](#4-analysis-and-signals)
  - [5. Rendering](#5-rendering)
  - [6. UI](#6-ui)
  - [7. Checks and tooling](#7-checks-and-tooling)

## 1. Goals

- Follow instruments: a shared catalogue of stocks, indices and other instruments, and for each user a private profile and named watchlists.
- Analyse them: market data, indicators and signals (sections 3 to 5).
- A static site: TypeScript and Vite in the browser, Supabase for sign-in and storage, deployed to GitHub Pages. The only server code is one Supabase Edge Function, `market`, which fetches prices (section 3).

## 2. Architecture

```text
src/
  main.ts                 entry: imports the styles; swaps sign-in and app on auth changes
  vite-env.d.ts           types for the VITE_SUPABASE_* env values
  styles/                 imported by main.ts in this order (the cascade depends on it)
    theme.css             colour variables for both themes, base elements (section 6)
    components.css        controls, buttons, wordmark and emblem
    sign-in.css           signed-out screen
    workspace.css         top bar, watchlist rail, list, quote rows, direction colours
    instrument.css        instrument panel, chart card, studies, history, stats
    layout.css            breakpoints for the signed-in view (1180 px, 760 px)
    dialog.css            Settings and the ask() dialogs
  core/
    math.ts               clamp, lerp, invLerp, a seeded generator: no imports, for any layer
  data/
    supabase.ts           supabase-js client, scoped to the trade_lens schema
    database.types.ts     types for db/schema.sql
    user-profile.ts       the signed-in user's name
    user-preferences.ts   the signed-in user's saved preferences
    watchlists.ts         watchlist and catalogue queries
    market.ts             prices, through the market function, with a one-minute cache
  analysis/
    indicators.ts         moving averages, Bollinger Bands, RSI, MACD, volatility; intraday test, benchmark rebase
    signals.ts            crosses of those indicators, and volume spikes
  ui/
    dom.ts                el() and svg() element builders, error messages
    format.ts             price, currency, percent, number and date formatting
    dialog.ts             ask(): Trade Lens dialogs in place of confirm() and prompt()
    preferences.ts        saved theme, chart range, indicators and benchmark (localStorage and the account)
    settings.ts           the Settings button and dialog
    sign-in.ts            signed-out screen and its backdrop; signed-in top bar
    emblem.ts             emblem and wordmark
    watchlists.ts         signed-in view: watchlist rail, search, list actions
    url.ts                the open list and instrument in the URL and title
    quote-rows.ts         a watchlist's quote rows, and filling in their prices
    instrument.ts         instrument panel: quote, chart, range and study toggles
    instrument-tables.ts  the panel's stats grid and history table
    chart-options.ts      chart ranges and studies, and their labels
    charts/
      shared.ts           geometry and helpers shared by the charts
      sparkline.ts        watchlist-row sparkline and move badge
      price.ts            price chart, with volume, moving averages and Bollinger Bands
      panes.ts            RSI, MACD and volatility panes
  supabase/               Supabase CLI workdir (Deno, not part of the Vite build)
    functions/
      market/index.ts     the market Edge Function
      _shared/market/
        types.ts          request, response and provider types, shared with the browser
        providers.ts      provider registry
        yahoo.ts          Yahoo Finance provider
db/                       Supabase SQL (section 3)
public/                   icon.svg, rendered PNG icons, manifest.webmanifest
```

- Dependencies run one way: `ui/` uses `data/` and `analysis/`, never the reverse; `analysis/` has no DOM; `core/` imports nothing and anything may import it. Within `ui/`, shared vocabulary (`chart-options.ts`, `preferences.ts`, `format.ts`, `dom.ts`) imports nothing from the screens. Values more than one module relies on are named once: `MAX_INSTRUMENTS` and `QUOTE_TTL_MS` in `_shared/market/types.ts` (the function and the browser), `WATCHLIST_NAME_MAX` in `data/watchlists.ts` and `PROFILE_NAME_MAX` in `data/user-profile.ts` (matching the schema's CHECKs), the indicator periods in `PERIODS` in `analysis/indicators.ts` (the maths and the chart labels), and `DAY_S` and `isIntraday()` there too (the volatility maths, the chart dates, the history table and the row tags all ask whether bars are intraday the same way: by their average spacing, not by which range was asked for), and the chart geometry (`W`, `LEFT`, `RIGHT`, `TOP`) in `ui/charts/shared.ts`.
- Each file opens with a comment saying what it's for, then its imports, then constants (exported or not), then types (exported or not) and the constants that need them, then functions (helpers first, then exported ones).
- Screens are functions that build DOM and keep their state in closures; there are no classes. Anything that holds a listener or timer gives a way to release it: `renderInstrument` returns a cleanup function (its Settings listener is tied to an `AbortController`), and the watchlist refresh timer stops itself once its view leaves the page.
- `main.ts` listens to `onAuthStateChange`. It fires once with the stored session, then on every sign-in, sign-out and token refresh; the page rebuilds only when the user changes, and the rebuild is deferred out of the callback, as supabase-js advises. On sign-in it waits for `syncPreferences` (`ui/preferences.ts`) before building the workspace, so Settings and the charts open with the account's preferences.
- `data/supabase.ts` is `null` when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` aren't set, and the app shows a notice instead of failing. The session lives in localStorage and refreshes itself; every request carries the user's token, which is what `auth.uid()` in the database policies reads.
- `data/database.types.ts` is written by hand in the shape the Supabase type generator produces. Replace it with `npx supabase gen types typescript --project-id <id> --schema trade_lens` output, and keep it in step with `db/schema.sql` either way.
- `data/watchlists.ts`, `data/user-profile.ts` and `data/user-preferences.ts` don't filter by user: row-level security returns only the signed-in user's rows. `searchInstruments` strips everything but symbol and name characters, because the query goes into a PostgREST filter string where `,` `(` `)` and the wildcards are syntax.

### Supabase setup

1. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon or publishable key, never `service_role`) in `.env.local`. The deploy workflow reads them from the `github-pages` environment secrets. Vite bakes them into the JavaScript, so they're public by design; the policies in `db/schema.sql` protect the data.
2. Run the `db/` files in the SQL editor (section 3), then add `trade_lens` under Project Settings > Data API > Exposed schemas, or every request answers 406. After pulling a change to `db/`, re-run `schema.sql` and then `supabase-anon.sql`; existing data stays.
3. Authentication > Providers: enable Email. There's no sign-up in the app; add users under Authentication > Users. Each new user gets a `user_profile` row automatically and adds their name in Settings.
4. Deploy the market function: `npx supabase login`, then `npm run functions:deploy -- --project-ref <ref>`, where `<ref>` is the ID at the start of the project URL (`<ref>.supabase.co`), not the project's name. Until it's deployed, prices fail with a CORS error in the console: the gateway answers the preflight for a missing function with a 404.

## 3. Data

### Profiles and watchlists (Supabase)

Run in the Supabase SQL editor, in order:

1. `db/schema.sql`: the `trade_lens` schema, tables, triggers, grants and policies. Re-runnable. It doesn't alter tables that already exist, with one exception: a database from before `user_profile` has its `watchlist.owner` column renamed to `user_id` and pointed at `user_profile`, in place, keeping every watchlist. For any other table change, rebuild with `db/clean.sql` first.
2. `db/seed.sql`: 74 sample instruments (18 headline indices, 10 STOXX Europe 600 sectors, 46 stocks). Set `seed_email` at the top to also seed five sample watchlists for that account; it stops with an error if no account has that email.
3. `db/supabase-anon.sql`: public read access to the catalogue. Re-run it after `schema.sql`, which revokes anon's access.

`db/clean.sql` drops the whole schema and its data so you can rebuild from scratch. There's no undo.

Tables:

- `instrument`: the shared catalogue, not owned by any user. Columns: `symbol`, `symbol_alt`, `exchange`, `kind` (stock, index, etf, fund, bond, currency, crypto, commodity, future or option), `name`, `isin`, `currency` (ISO 4217), `country` (ISO 3166 alpha-2), `sector`, `industry`, and `details`, a JSON object for anything else a data source provides. `symbol` is the market's preferred ticker, from the listing exchange or the index provider (AAPL, SPX, UKX). `symbol_alt` holds the Yahoo Finance form (^GSPC, BP.L) where it differs, and is NULL otherwise. Symbols are upper case; one row per symbol and exchange, and `exchange` is `''` when not recorded (indices, unknown venues).
- `user_profile`: one row per account, holding the user's `first_name` and `last_name` (each 1 to 100 characters, NULL until given) with `created_at` and `updated_at`. A trigger on `auth.users` makes the row when an account is created, and `schema.sql` backfills accounts made before that, so every user has one. Another trigger keeps the timestamps: `created_at` never changes after the insert, and `updated_at` moves on every update, whoever writes the row. Deleting the account deletes the profile.
- `user_preference`: a user's settings, one row per `(user_id, preference)`: `preference` is the name (lower case letters, digits and hyphens, up to 64 characters) and `preference_value` its value as text (up to 1,000 characters), with `created_at` and `updated_at` kept as for the profile. The app decides the names and reads the values back through its own checks: `theme`, `chart-range`, `chart-studies` and `chart-compare`, the same values it keeps in localStorage under `trade-lens:<name>`. `user_id` defaults to `auth.uid()` and references `user_profile`, so preferences go with the account.
- `watchlist`: a user's named group. `user_id` defaults to `auth.uid()` and references `user_profile`, so deleting an account removes its profile and then its watchlists. Names are unique per user.
- `watchlist_item`: an instrument in a watchlist, owned through `watchlist_id`. Following an instrument means putting it in a watchlist; deleting the item removes it from that group only. Deleting a watchlist removes its items.

Access:

| | anon | signed-in user | service role |
| --- | --- | --- | --- |
| `instrument` | read (with `supabase-anon.sql`) | read, add | everything |
| `user_profile` | none | own row: read, set the name | everything (but the timestamps stay the database's) |
| `user_preference` | none | own rows: read, set a value | everything (but the timestamps stay the database's) |
| `watchlist` | none | own rows: read, create, rename, delete | everything |
| `watchlist_item` | none | own watchlists' items: read, add, remove | everything |

Writes the policies refuse to a signed-in user fail with error `42501` on insert; updates and deletes of other users' rows succeed with 0 rows. Items have no update grant, so they can't be moved between watchlists. A profile can't be deleted, given to another user, or have its timestamps set by a signed-in user.

### Market data

Prices come from the `market` Edge Function (`src/supabase/functions/market`). It runs server-side because data sources don't send CORS headers and Yahoo's stats need a cookie. Supabase verifies the caller's JWT, so only signed-in users can call it. It takes a POST with one of:

- `{ instruments: InstrumentRef[], range? }` (at most 50): today's quote and the series for `range` (default 1d) for each, `null` where the source has nothing. Used by the watchlist rows: 1d for the prices and sparklines, and 6mo once per list for the signal tags. A function deployed before `range` was accepted ignores it and answers with 1-day series; the rows then skip the tags rather than read signals off intraday bars.
- `{ instrument: InstrumentRef, range }`: today's quote, the series for `range` (1d, 5d, 1mo, 6mo, ytd, 1y, 5y, max) and stats. Used by the instrument panel.

Either can name a `provider`; the default is the `MARKET_PROVIDER` secret, else `yahoo`. Responses are cached per function instance for 60 seconds, and the browser caches quotes for a minute too.

Providers implement `MarketProvider` in `_shared/market/types.ts`: `resolve` (catalogue instrument to the source's symbol, or `null`), `chart` and `stats`. To add one (Google Finance, say), write `_shared/market/<name>.ts` and add it to `PROVIDERS` in `providers.ts`; the browser and the function don't change.

The Yahoo provider uses Yahoo's unofficial endpoints: `v8/finance/chart` for quotes and series, and `v10/finance/quoteSummary` (with a cookie and crumb) for stats. They're undocumented, can change or rate-limit without notice, and aren't licensed for redistribution. It looks instruments up by `symbol_alt`, falling back to `symbol`.

The seed's instrument detail columns (`isin`, `currency`, `country`, `sector`, `industry`) are still empty; nothing writes market data back to the database.

## 4. Analysis and signals

`src/analysis/indicators.ts` computes indicators in the browser from the chart's closes; none of them needs data beyond what the chart already loads. Each returns one value per bar, or null until it has enough history. They're worked out over the loaded range only, so each starts partway in: SMA 50 needs 50 bars.

- Moving averages: simple, 20 and 50 bars.
- Bollinger Bands: a 20-bar SMA, with bands 2 population standard deviations either side.
- RSI: Wilder's, 14 bars.
- MACD: 12- and 26-bar EMAs, a 9-bar signal line and a histogram. Each EMA is seeded with its period's simple average.
- Volatility: the 20-bar sample standard deviation of log returns, annualised in percent. For intraday bars that's √(bars per trading day × 252); for longer bars, √(bars per year), from the time they cover.

Checked against StockCharts' worked RSI example (70.53) and cases with known answers (flat and steadily rising prices); that check isn't in the repo.

`src/analysis/signals.ts` finds signals: bars where something crossed, each with the way it went (up or down). They describe what happened, not what will; nothing is labelled bullish or bearish.

- Moving averages: SMA 20 crossing SMA 50 (up is a golden cross, down a death cross).
- MACD crossing its signal line.
- RSI going above 70 (overbought) or below 30 (oversold). Coming back out isn't a signal.
- A close going above the upper Bollinger Band or below the lower one. Coming back inside isn't a signal.
- Volume at least 2× its average over the 20 bars before (up or down by that bar's close against the one before).

A cross needs the two sides to have differed before: a line that sits exactly on the other, then leaves it, doesn't count. Checked against series with known answers (a slide then a rally gives one golden cross; a rise then a fall gives RSI into overbought once and no signal on the way back); that check isn't in the repo either.

## 5. Rendering

Charts are plain SVG (`ui/charts/`), coloured by `--chart-up` and `--chart-down`:

- The sparkline in each watchlist row: today's closes, with a dotted line at the previous close.
- The price chart in the instrument panel: closes with a faded area, price gridlines and time labels suited to the range. Volume bars, moving averages and Bollinger Bands are drawn on it when switched on, with a legend in the top left. RSI, MACD and volatility each get a pane underneath, with the same left and right margins so the time axes line up. Indicator lines use `--study-a`, `--study-b` and `--study-c`, which keep clear of amber and of green and red. With Signals on, each signal is a triangle at its bar, ▲ under the line for an upward cross and ▼ over it for a downward one, in `--mark-up` and `--mark-down`: a green and a red that differ from the price line's, outlined in the panel colour so they show on it. The hover readout names any signal on the hovered bar on a second line. Over 1D it also shows the previous close. Over 1D it's coloured by the move since yesterday's close; over any other range, by the move across the range. Hovering over the price chart or a pane (or dragging sideways on a phone) marks the nearest bar with a dashed line and a dot on each line, and shows its values in the top-right corner, coloured and ordered like the legend: the date, then the close (labelled "Close"), Bollinger Bands (upper / mid / lower) and the moving averages on the price chart, or the pane's lines (RSI; MACD and signal; volatility). Values still warming up show "—". The date is `DD MMM YY` (`chartDate` in `ui/format.ts`, English months whatever the locale), with the time added for intraday bars, on the exchange's clock. `hoverReadout` in `ui/charts/shared.ts` draws it for every chart, and `linkHover` passes the pointer to every chart in the panel's chart box, so the price chart and its panes mark the same bar together.
- A benchmark ("Compare with" under the studies: any index in the catalogue) is drawn on the price chart as a dashed line, rebased so it starts at the instrument's first close: on one axis, the gap between the lines is the relative performance. Each bar takes the benchmark's latest close at or before it, matched by UTC day for daily and longer bars, since markets open at different hours. The hover readout gives both moves since the start. The benchmark is fetched with each load and refresh; if it fails, the chart carries on without it. The last one chosen is saved as `trade-lens:chart-compare` and opens with the next chart.

_TODO: three.js scene and other visualisations._ three.js is installed but not used yet.

## 6. UI

- **Screens.** Signed out: the splash (`ui/sign-in.ts`, a candlestick chart drawn as SVG from a seeded random walk (`rng` in `core/math.ts`), so it's the same every load and needs no image file) with the title and the email and password sign-in centred on it. Signed in: a top bar (wordmark, then the Settings cog and Sign out on the right), watchlists down the side (a tab strip under 760 px), and catalogue search above the selected list's quote rows. Each row shows the symbol and name, today's sparkline, the price and the day's move; prices refresh every minute while the tab is visible. A row with a signal in its last five daily bars gets a tag after the symbol: the signal's code and an arrow for the latest one (`BB▼`, `MA▲`), every one of them with its date in the tooltip, and the latest in words for screen readers. The tags are worked out once per list, as daily signals change once a day. Choosing a row opens the instrument panel beside the rows, or in place of them at 1180 px and under. The panel shows the price and move, a chart with range buttons and indicator toggles, and the stats the source has. The History toggle adds a table of the range's bars, newest first: close, change and volume. An open panel refreshes its quote and chart every minute too, quietly: the chart isn't dimmed, and a failed refresh leaves the last prices up.
- **Theme.** All colours are CSS variables on `:root` in `src/styles/theme.css`, redefined under `:root[data-theme="light"]`. Dark is the default. Navy-slate surfaces, one amber accent (`--signal`) for actions; green and red are kept for direction: price moves (`--up`, `--down`) and signal markers (`--mark-up`, `--mark-down`). Focus rings use `--focus`, which darkens in the light theme so it stays visible on white. Type is IBM Plex Sans (Google Fonts) with tabular numerals.
- **Settings.** `ui/settings.ts` is a native `<dialog>` (`showModal()` traps focus, closes on Escape and returns focus to the cog) holding a menu and three pages, one shown at a time. The menu shows who is signed in (name and email) and a row for each page with its current value: **Account** (the name, or "Add your name"), **Theme** (Dark or Light) and **Charts** (the default range and indicators, e.g. "1Y · Volume"). Choosing a row shows its page and focuses its heading; "← Settings" goes back and focuses the row again; closing the dialog leaves it on the menu for next time. The Account page edits the first and last name in place and saves them to the profile, and the menu's name follows at once; the profile is read each time Settings opens. Preferences are saved in localStorage and, while signed in, to `user_preference` too, so they follow the user between devices. At sign-in the account's values replace this device's, and any the account doesn't have yet are saved to it from this device; after that each change is written to both, and if the account write fails the change still holds here. The theme is saved as `trade-lens:theme`; an inline script in `index.html` applies it before first paint so a light page never flashes dark. The range is saved as `trade-lens:chart-range` (default 1Y) and is the range the instrument panel opens on. The default indicators are saved as `trade-lens:chart-studies`, a comma-separated list (default: volume only). The toggles on a chart change only that view, not the defaults. Changing the defaults redraws an open chart straight away: Settings fires `trade-lens:studies-changed` on `window`, and the open panel's listener follows it; the listener is removed when the panel closes.
- **URL.** `ui/url.ts` keeps the open watchlist and instrument in the query string, `?list=<watchlist id>&symbol=<SYMBOL:EXCHANGE>` (`venue()` in `ui/format.ts`), so they can be bookmarked; the page title follows ("AVGO – US Tech – Trade Lens"). A query string, not a path, because GitHub Pages has no fallback to `index.html` for deeper paths. Choosing a list or an instrument, or closing the panel, adds a history entry, so Back and Forward step through them (and Back closes the panel on a phone); corrections, such as a renamed or deleted list, replace the entry instead. On start-up, and after signing in from a bookmark, the view opens what the URL names; a list that isn't the user's falls back to their first list, and an instrument that isn't in the list to no panel. Signing out clears the list and instrument from the URL and the title (`main.ts`, replacing the entry), so the next person to sign in on the device starts at their own first list.
- **Emblem and icons.** The emblem is a lens over three candlesticks in an uptrend. `ui/emblem.ts` draws it inline, coloured by the theme; `public/icon.svg` is the same mark with fixed colours on a navy tile. `apple-touch-icon.png` (180 px, the one size iOS needs), `icon-192.png` and `icon-512.png` are rendered from `icon.svg` and must be re-rendered when it changes; `manifest.webmanifest` lists them.
- **Accessibility.** Plain buttons, forms and labels; text inserted with `textContent` only (`ui/dom.ts`); status messages in `role="status"` regions; focus returns to the list after re-renders; the splash's price line doesn't animate under `prefers-reduced-motion`.
- **Dialogs.** Every pop-up is a Trade Lens dialog, never the browser's `alert`, `confirm` or `prompt`. `ask()` in `ui/dialog.ts` covers confirmations and short forms (Delete and Rename): a native `<dialog>`, styled by `.dialog` like Settings, with a title, an optional message and any number of required text fields. It resolves to the trimmed field values in order (`[]` for a plain confirmation), or to `null` on Cancel, Escape or a click on the backdrop.

## 7. Checks and tooling

- `npm run dev`: dev server on <http://localhost:5392/trade-lens/>.
- `npm run typecheck`.
- `npm run build`: typecheck, then a static site in `dist/`.
- `npm run preview`: serve `dist/` on the same port.
- `npm run format`: Prettier.
- `npm run functions:check`: `deno check` the market function.
- `npm run functions:deploy -- --project-ref <ref>`: deploy it (`supabase --workdir src`, since the CLI's `supabase/` folder lives under `src/`).

Deno and the Supabase CLI are devDependencies, so neither needs a global install. `tsconfig.json` excludes `src/supabase/functions`: that code is Deno, checked by `functions:check`. The browser imports only `_shared/market/types.ts`, which is plain TypeScript.

There's no automated test suite yet. The SQL in `db/` (grants, policies, triggers, seeding and the upgrade from `watchlist.owner`) and the Yahoo provider have been tested against stand-ins (PGlite for Supabase's roles and `auth` schema, a mocked `fetch` for Yahoo), but those harnesses aren't in the repo.
