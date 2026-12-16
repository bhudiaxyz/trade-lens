# AGENTS

Instructions for coding agents working in this repository. Explicit user instructions take priority.

## Project facts

- Trade Lens: a stock market trading and analysis tool. TypeScript, Vite, Supabase (`@supabase/supabase-js`); package manager npm. Charts are plain SVG (`src/charts/`); three.js is installed but unused. `CONTRIBUTING.md` is the design document: architecture, database, market data, analysis, rendering and UI. `README.md` is the user guide.
- Commands:
    - `npm run dev`: dev server on port 5392 (`/trade-lens/`).
    - `npm run typecheck`.
    - `npm run build`.
    - `npm run format`: Prettier (run it on the files you touch only).
    - `npm run functions:check`: `deno check` the market Edge Function.
    - `npm run functions:deploy -- --project-ref <ref>`: deploys it. Deploying is outward-facing; leave it to the user.
    - `npm run smoke`: smoke tests for the pure code in `src/lib/` and `src/analysis/`, and the option tables (`scripts/smoke.ts`). There's no browser test suite yet.
    - `npm run layers`: checks imports against the layers table, features importing each other, cycles, and that `lib/` and `analysis/` stay pure (`scripts/layers.ts`).
- Layout: all source is under `src/`, in seven layers (see "Architecture" below and `CONTRIBUTING.md` "2. Architecture"). `src/styles/` holds the CSS (imported in order by `src/main.ts`), `db/` the Supabase SQL. `src/supabase/` is the Supabase CLI workdir: Edge Functions in Deno, excluded from `tsconfig.json`; the browser imports only `functions/_shared/market/types.ts`.
- Market data providers implement `MarketProvider` and register in `src/supabase/functions/_shared/market/providers.ts`; the browser never calls a data source directly.
- Security lives in `db/schema.sql` and `db/supabase-anon.sql`: only `instrument` and the active catalogue watchlists are public (signed-in users may also add instruments); `user_profile`, `user_preference`, `watchlist`, `watchlist_item` and `user_annotation` are readable and writable only by their signed-in user. Never weaken a grant or policy to make something work. Schema changes need matching updates to `src/data/database.types.ts`, `schema.sql` builds a new database and stays re-runnable, and changes to existing tables also go in `db/migration.sql` as idempotent ALTERs that keep every row (see `CONTRIBUTING.md` "3. Database").
- Only the anon or publishable key goes in the browser (`VITE_SUPABASE_ANON_KEY`); never the `service_role` key. Don't read or print `.env.local`.
- Colours are CSS variables in `src/styles/theme.css`, defined for every theme (`:root, [data-theme="dark"]` and each `[data-theme="…"]` block); don't hard-code colours elsewhere. Amber (`--signal`) is for actions; green and red are reserved for direction: price moves (`--up`, `--down`) and signal markers (`--mark-up`, `--mark-down`).
- The PNG icons in `public/` are rendered from `public/icon.svg`; re-render them when it changes.

## Architecture

The browser code is in seven layers. A file may import only from the layers its row allows, all earlier in the table; type-only imports of `data/` (a `Quote`, a `Series`) are allowed anywhere.

| #   | Layer         | Holds                                                                                                     | May import                                    |
| --- | ------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | `lib/`        | pure helpers: `math.ts`, `format.ts`                                                                      | nothing                                       |
| 2   | `analysis/`   | pure maths and domain logic: indicators, signals, performance, backtest, daily figures, screener, summary | `lib/`                                        |
| 3   | `data/`       | Supabase and the market function, and their types                                                         | `lib/`                                        |
| 4   | `config/`     | what the app offers: `chart-options.ts` (ranges, studies, groups)                                         | `lib/`, `analysis/`                           |
| 4   | `state/`      | what the user chose: `preferences.ts` (saved settings and their change events), `url.ts`                  | `lib/`, `analysis/`, `config/`, `data/`       |
| 5   | `components/` | generic UI with no trading in it: `dom.ts`, `dialog.ts`, `choice-menu.ts`, `emblem.ts`                    | `lib/`                                        |
| 6   | `charts/`     | the SVG charts, drawn from `Point`s (`analysis/bars.ts`)                                                  | `lib/`, `analysis/`, `config/`, `components/` |
| 7   | `features/`   | the screens: `lists/`, `instrument/`, `settings/`, `help.ts`; `shared/` for trading UI more than one uses | all of the above                              |
| 7   | `app/`        | the shell: `sign-in.ts` and the workspace, `app/watchlists/`, which puts features together                | all of the above, and `features/`             |

`main.ts` starts the app and may import anything.

Rules:

- Never import against the table: no import from a later layer, no cycles (`npm run layers` checks both). If code needs something from a later layer, the code is in the wrong place; move it, don't add the import.
- `lib/` and `analysis/` stay pure: no DOM, no `window` or `document`, no `localStorage`, no network, no timers. They must run in Deno for `npm run smoke`.
- Only `data/` calls Supabase or the market function; `state/` and the screens go through it. Nothing else builds requests.
- Work numbers out in `analysis/` and return them as data; the UI only draws them. A screen that needs maths gets a pure function in `analysis/` with a check in `scripts/smoke.ts`, not inline calculations.
- `components/` knows nothing about trading: no instruments, lists, prices, studies or preferences, only plain values and callbacks. A control that knows trading goes in `features/shared/`.
- `config/` is fixed for every user; `state/` is per user. A new saved setting goes in `state/preferences.ts` with a change event; a new study or label goes in `config/chart-options.ts`.
- Features never import each other (`features/shared/` is the exception). Code two features need moves down: to `analysis/` (logic), `components/` (generic UI) or `features/shared/` (trading UI). Only `app/` composes features.
- Session state of a screen (a sort order, the screens switched on) lives with the screen, not in `analysis/`.
- A constant more than one module relies on lives in the lowest layer that needs it, named once (the table in `CONTRIBUTING.md` "Dependency rules").
- Keep a file to one job; past about 300 lines, split along what changes together.
- When you add, move or rename a file, update the source tree in `CONTRIBUTING.md` and any path named in docs or comments, and fix imports by moving the file (not with re-exports left behind).

Where new code goes: `CONTRIBUTING.md` "Where new code goes".

## Working

- Read the files the user names first, then expand only as far as needed. Use `rg` and targeted globs; skip `node_modules`, `dist` and lockfiles.
- Make the smallest change that fully solves the task. No unrelated refactors, cleanup, dependency changes or formatting.
- Follow existing conventions and reuse existing helpers before adding new ones. Avoid abstractions for a single use.
- No `any`, `@ts-ignore` or loosened compiler settings to make code compile. Use assertions only where the invariant is real.
- Browser code: no Node-only APIs. Clean up listeners, observers and timers when their lifecycle ends (an `AbortController` or a returned cleanup). Avoid allocation and DOM queries in per-pointer-move handlers.
- Keep accessibility: focus indicators, labels, keyboard navigation and `prefers-reduced-motion`.
- Insert names and labels with `textContent`, never raw HTML.
- Every search field, including a searchable drop-down, shows a search icon: with a × to clear it: build it with `searchBox()` in `src/components/dom.ts` (`choiceMenu()` and `searchPage()` already do).
- Show dates in the user's date format (Settings > Locale, DD MMM YYYY by default) through `date()`, `chartDate()` or `dayMonth()` in `src/lib/format.ts`, never `toLocaleDateString`. Anything showing dates redraws on `LOCALE_CHANGED` (`state/preferences.ts`), as the instrument panel and the quote rows do. Axis ticks that show only a weekday, month or year are exempt.
- Show times on the 24-hour clock as HH:MM in UTC (`chartDate(…, true)`); a time beside a date makes that date the UTC one. A quote's exchange time (as of, closed) is the exception: the exchange's clock as is, then the user's time zone (Settings > Locale, UTC by default) in brackets (`marketTime()`: "14 Dec 2026 16:00 EST (21:00 UTC)"). Name a time zone by its abbreviation (EST, BST, CET, JST) through `zoneName()`, never as an offset such as GMT-5; add a missing zone to `ZONE_NAMES` in `format.ts`, keeping it in name order.
- Pop-ups use `ask()` (`src/components/dialog.ts`) or a styled `<dialog>`, never `alert`, `confirm` or `prompt`.
- Build controls with the shared builders (`button()`, `toggles()`, `statusLine()`, `chip()`, `tint()` in `src/components/dom.ts`, `choiceMenu()`), and take sizes from the tokens in `theme.css`: fonts from the type scale (`--text-*`, `--title-*`, `--chart-text-*` for chart SVG), and `--radius`, `--radius-lg`, `--top-bar`.
- A setting takes effect on what's open at once: its save in `src/state/preferences.ts` dispatches an event (`STUDIES_CHANGED`, `RANGE_CHANGED`, `COMPARE_CHANGED`, `SUMMARY_CHANGED`, `LOCALE_CHANGED`, or a new one for a new kind of setting), and every open view that uses the setting listens for it (removing the listener when the view goes).
- A new keyboard shortcut goes in the Help dialog's list too (`SHORTCUTS` in `src/features/help.ts`).
- File layout, in this order:
    1. The header comment, then the imports (and re-exports).
    2. Constants, exported and not (including exported values such as a client or a provider object).
    3. Types, exported and not, followed by any constants that need them (typed with, or built from, a type in the same file).
    4. Functions: non-exported helpers first, then exported functions (`const` arrow functions count as functions).
       Statements that run when the module loads (`Deno.serve`, `main.ts`'s start-up) come last.
       Within that order, a constant or type comes after every constant or type it refers to, whether imported or defined in the file. Function bodies may refer to anything, as they run later.
- Name a value once when more than one module relies on it (see `CONTRIBUTING.md` "2. Architecture").
- Don't add, remove or upgrade dependencies unless the task needs it.

## Comments and docs

- Inline comments explain non-obvious constraints, invariants and browser or GPU quirks, never what the code plainly does. No diary notes or instructions to agents in source.
- When a change invalidates documentation, update it in the same change. Technical detail goes in `CONTRIBUTING.md`. `README.md` stays user-facing.

## Testing and verification

- After a change, run the narrowest relevant check: usually `npm run typecheck`, plus `npm run smoke` for changes to `src/lib/`, `src/analysis/` or `chart-options.ts`. Add `npm run build` for UI, entry-point or build changes, and `npm run layers` when you add, move or change the imports of a file.
- Visual changes: look at the running app on a desktop and a phone viewport, in a dark and a light theme.
- Stop every dev or preview server you start, including the Vite process under it, and never point one at a dummy Supabase URL on the shared port 5392.
- If something can't be verified, say exactly what and why. Don't claim it works.

## Safety

- Preserve user changes unrelated to the task. Don't revert code because it differs from what you expected.
- Never commit, push, change branches, rewrite history or delete files unless asked.
- Don't bypass hooks or checks (`--no-verify`).
- Never expose secrets. Browser-exposed env values are public.

## Reporting

- Be concise. Give the root cause first on failures, and state what was verified and what wasn't.
- Keep post-change summaries short (about five bullets).
