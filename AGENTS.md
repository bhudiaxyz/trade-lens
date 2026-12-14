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
    - `npm run smoke`: smoke tests for the maths, formats and option tables (`scripts/smoke.ts`). There's no browser test suite yet.
- Layout: `src/data/` talks to Supabase, `src/analysis/` holds pure maths with no DOM (`indicators.ts`, `signals.ts`, `performance.ts`), and the rest of `src/` builds the DOM: the screens (`watchlists/`, `lists/`, `instrument/` for the instrument panel, `settings/`, `help.ts`, `sign-in.ts`), `charts/`, and `common/` for what they share (`dom.ts`, `format.ts`, `dialog.ts`, `choice-menu.ts`, `compare-picker.ts`, `chart-options.ts`, `preferences.ts`, which import no screen, and `math.ts`: clamp, lerp, a seeded generator, with no imports, that any layer may use), `src/styles/` holds the CSS (imported in order by `src/main.ts`), `db/` holds the Supabase SQL. `src/supabase/` is the Supabase CLI workdir: Edge Functions in Deno, excluded from `tsconfig.json`; the browser imports only `functions/_shared/market/types.ts`. All source lives under `src/`. See the source tree and dependency rules in `CONTRIBUTING.md` "2. Architecture"; keep imports one-way (the DOM code uses `data/` and `analysis/`, never the reverse) and free of cycles.
- Market data providers implement `MarketProvider` and register in `src/supabase/functions/_shared/market/providers.ts`; the browser never calls a data source directly.
- Security lives in `db/schema.sql` and `db/supabase-anon.sql`: only `instrument` and the active catalogue watchlists are public (signed-in users may also add instruments); `user_profile`, `user_preference`, `watchlist`, `watchlist_item` and `user_annotation` are readable and writable only by their signed-in user. Never weaken a grant or policy to make something work. Schema changes need matching updates to `src/data/database.types.ts`, `schema.sql` builds a new database and stays re-runnable, and changes to existing tables also go in `db/migration.sql` as idempotent ALTERs that keep every row (see `CONTRIBUTING.md` "3. Database").
- Only the anon or publishable key goes in the browser (`VITE_SUPABASE_ANON_KEY`); never the `service_role` key. Don't read or print `.env.local`.
- Colours are CSS variables in `src/styles/theme.css`, defined for every theme (`:root, [data-theme="dark"]` and each `[data-theme="…"]` block); don't hard-code colours elsewhere. Amber (`--signal`) is for actions; green and red are reserved for direction: price moves (`--up`, `--down`) and signal markers (`--mark-up`, `--mark-down`).
- The PNG icons in `public/` are rendered from `public/icon.svg`; re-render them when it changes.

## Working

- Read the files the user names first, then expand only as far as needed. Use `rg` and targeted globs; skip `node_modules`, `dist` and lockfiles.
- Make the smallest change that fully solves the task. No unrelated refactors, cleanup, dependency changes or formatting.
- Follow existing conventions and reuse existing helpers before adding new ones. Avoid abstractions for a single use.
- No `any`, `@ts-ignore` or loosened compiler settings to make code compile. Use assertions only where the invariant is real.
- Browser code: no Node-only APIs. Clean up listeners, observers and timers when their lifecycle ends (an `AbortController` or a returned cleanup). Avoid allocation and DOM queries in per-pointer-move handlers.
- Keep accessibility: focus indicators, labels, keyboard navigation and `prefers-reduced-motion`.
- Insert names and labels with `textContent`, never raw HTML.
- Every search field, including a searchable drop-down, shows a search icon: with a × to clear it: build it with `searchBox()` in `src/common/dom.ts` (`choiceMenu()` and `searchPage()` already do).
- Show dates in the user's date format (Settings > Locale, DD MMM YYYY by default) through `date()`, `chartDate()` or `dayMonth()` in `src/common/format.ts`, never `toLocaleDateString`. Anything showing dates redraws on `LOCALE_CHANGED` (`common/preferences.ts`), as the instrument panel and the quote rows do. Axis ticks that show only a weekday, month or year are exempt.
- Show times on the 24-hour clock as HH:MM in UTC (`chartDate(…, true)`); a time beside a date makes that date the UTC one. A quote's exchange time (as of, closed) is the exception: the exchange's clock as is, then the user's time zone (Settings > Locale, UTC by default) in brackets (`marketTime()`: "14 Dec 2026 16:00 EST (21:00 UTC)"). Name a time zone by its abbreviation (EST, BST, CET, JST) through `zoneName()`, never as an offset such as GMT-5; add a missing zone to `ZONE_NAMES` in `format.ts`, keeping it in name order.
- Pop-ups use `ask()` (`src/common/dialog.ts`) or a styled `<dialog>`, never `alert`, `confirm` or `prompt`.
- Build controls with the shared builders (`button()`, `toggles()`, `statusLine()` in `src/common/dom.ts`, `choiceMenu()`), and take font sizes from the type scale in `theme.css` (`--text-*`, `--title-*`).
- A setting takes effect on what's open at once: its save in `src/common/preferences.ts` dispatches an event (`STUDIES_CHANGED`, `RANGE_CHANGED`, `COMPARE_CHANGED`, `SUMMARY_CHANGED`, `LOCALE_CHANGED`, or a new one for a new kind of setting), and every open view that uses the setting listens for it (removing the listener when the view goes).
- A new keyboard shortcut goes in the Help dialog's list too (`SHORTCUTS` in `src/help.ts`).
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

- After a change, run the narrowest relevant check: usually `npm run typecheck`, plus `npm run smoke` for changes to `src/analysis/`, `format.ts` or `chart-options.ts`. Add `npm run build` for UI, entry-point or build changes.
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
