// The signed-in view: a strip of index quotes across the top (ticker.ts); the user's watchlists, the signals screener
// and the curated market lists down the side (rail.ts); the selected one's instruments as quote rows (list-view.ts,
// screener-view.ts); and the instrument panel for the selected row. Every change re-reads the watchlists from the
// database. The URL carries the open list and instrument (state/url.ts). This file holds the view's state and does what
// the parts ask through the Workspace (shared.ts).

import { clamp } from "../../lib/math";
import { QUOTE_TTL_MS } from "../../data/market";
import type { Client } from "../../data/supabase";
import {
    type InstrumentSummary as Summary,
    listCatalogueWatchlists,
    listIndices,
    listWatchlists,
    removeFromWatchlist,
    type Watchlist,
} from "../../data/watchlists";
import { el, errorText, statusLine, typing } from "../../components/dom";
import { benchmarkIn, COMPARE_CHANGED } from "../../state/preferences";
import { renderInstrument } from "../../features/instrument/panel";
import { quoteRows, type QuoteRows } from "../../features/lists/quote-rows";
import { listKey, placeInUrl, writePlace } from "../../state/url";
import { SEARCH_ID } from "./instrument-search";
import { renderList } from "./list-view";
import { renderRail } from "./rail";
import { screenerView } from "./screener-view";
import type { Workspace } from "./shared";
import { indexTicker } from "./ticker";

const PRICE_WAIT_MS = 6000; // the most start-up waits for the first prices before showing the rows without them

// Resolves once the view is ready to show: the lists in, and the first prices (or PRICE_WAIT_MS); `step` names each
// stage for the boot splash.
export async function mountWatchlists(
    root: HTMLElement,
    db: Client,
    step: (label: string) => void = () => {}
): Promise<void> {
    let lists: Watchlist[] = []; // the user's own, then the curated ones, then the screener
    let selectedKey: string | null = null; // listKey()
    let selectedInstrumentId: number | null = null;
    let rows: QuoteRows | null = null;
    let filling: Promise<void> = Promise.resolve(); // the latest rows' first fill
    let releasePanel: (() => void) | null = null;
    let indices: Summary[] = []; // for the relative strength benchmark
    const alive = new AbortController(); // ends with the view (see the refresh timer)

    const ticker = indexTicker(db);
    const nav = el("nav", { class: "lists", "aria-label": "Watchlists" });
    const view = el("section", { class: "list-view", "aria-labelledby": "list-title" });
    const status = statusLine();
    const detail = el("section", { class: "instrument" });
    root.replaceChildren(nav, view, detail);
    root.before(ticker.element);

    const selected = () => lists.find((list) => listKey(list) === selectedKey) ?? null;
    const ws: Workspace = {
        db,
        view,
        status,
        lists: () => lists,
        selected,
        indices: () => indices,
        select,
        change,
        renderNav,
        renderView,
        renderTable,
        closeInstrument,
        writeUrl,
        readUrl,
    };
    const screener = screenerView(ws);

    // Prices refresh as often as the market cache turns over, while the view is on the page; the timer stops itself
    // once the view is replaced (sign-out rebuilds the page).
    const refresh = setInterval(() => {
        if (!root.isConnected) {
            clearInterval(refresh);
            releasePanel?.();
            alive.abort();
            ticker.element.remove();
        } else if (!document.hidden) {
            void rows?.fill();
            void ticker.fill(indices);
        }
    }, QUOTE_TTL_MS);

    // The URL follows the selection (state/url.ts): `push` for the user's own moves, replace for corrections.
    function writeUrl(push: boolean): void {
        const list = selected();
        writePlace({ list, item: list?.items.find((i) => i.id === selectedInstrumentId) ?? null }, push);
    }

    // Shows what the URL names: on start-up, and on Back and Forward.
    function readUrl(): void {
        const { list, item } = placeInUrl(lists);
        if (list && listKey(list) !== selectedKey) {
            selectedKey = listKey(list);
            closeInstrument();
            renderNav();
            renderView();
        }
        if (list && item && item.id !== selectedInstrumentId) openInstrument(list, item);
        else if (!item && selectedInstrumentId != null) closeInstrument();
        writeUrl(false);
    }
    addEventListener("popstate", readUrl, { signal: alive.signal });
    // A new default comparison is the benchmark: the rows' relative strength and the screener's leaders are redone.
    addEventListener(
        COMPARE_CHANGED,
        () => {
            screener.reset();
            renderView();
        },
        { signal: alive.signal }
    );
    // "/" jumps to the search, as on most sites with one, and j and k open the next and previous instrument in the
    // list, as in mail and feed readers; not while the user is typing somewhere.
    addEventListener(
        "keydown",
        (event) => {
            const search = document.getElementById(SEARCH_ID);
            if (typing(event) || event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.key === "/" && search) {
                event.preventDefault();
                search.focus();
            } else if (event.key === "j" || event.key === "k") nextInstrument(event.key === "j" ? 1 : -1);
        },
        { signal: alive.signal }
    );

    // The curated lists are extras: if they can't be read, the user's own still show.
    // `step` names the stages for the boot splash; both are requested at once, then awaited in turn.
    async function load(step: (label: string) => void = () => {}): Promise<void> {
        const markets = Promise.all([
            listCatalogueWatchlists(db).catch(() => [] as Watchlist[]),
            indices.length ? indices : listIndices(db).catch(() => [] as Summary[]),
        ]);
        const mine = listWatchlists(db);
        mine.catch(() => {}); // awaited below; this only stops it counting as unhandled while the markets load
        step("Loading markets");
        const [curated, idx] = await markets;
        step("Loading your watchlists");
        const own = await mine;
        indices = idx;
        screener.reset(); // the lists may have changed
        // The screener last: never the default; a curated list can't take its slug.
        lists = [...own, ...curated.filter((list) => list.slug !== screener.slug), screener.list];
        if (!selected()) selectedKey = lists[0] ? listKey(lists[0]) : null;
    }

    // The next (1) or previous (-1) instrument in the list's current view and order, opened and focused.
    function nextInstrument(by: 1 | -1): void {
        const picks = [...view.querySelectorAll<HTMLButtonElement>(".list-body button[data-id]")];
        if (!picks.length) return;
        const at = picks.findIndex((b) => b.dataset.id === String(selectedInstrumentId));
        const next = picks[at < 0 ? (by > 0 ? 0 : picks.length - 1) : clamp(at + by, 0, picks.length - 1)];
        next.click();
        next.focus();
    }

    // Runs a change, re-reads and re-renders; on failure reports it and leaves the view as it was.
    async function change(action: () => Promise<void>, done?: () => void): Promise<void> {
        try {
            await action();
            await load();
            renderNav();
            done ? done() : renderView();
        } catch (error) {
            status.textContent = errorText(error);
        }
    }

    function select(list: Watchlist): void {
        selectedKey = listKey(list);
        closeInstrument();
        renderNav();
        renderView();
        writeUrl(true);
    }

    function renderNav(): void {
        renderRail(nav, ws, screener.list, screener.scanned());
    }

    function renderView(): void {
        const list = selected();
        if (!list)
            view.replaceChildren(
                el("h2", { id: "list-title" }, "No watchlists yet"),
                el("p", { class: "empty" }, "Create a watchlist to start following instruments."),
                status
            );
        else if (list === screener.list) screener.render();
        else renderList(ws, list);
    }

    function renderTable(wrap: HTMLElement, list: Watchlist): void {
        rows = quoteRows(db, list, {
            open: (item) => {
                openInstrument(list, item);
                writeUrl(true);
            },
            remove: list.slug
                ? undefined
                : (item) =>
                      void change(
                          () => removeFromWatchlist(db, list.id, item.id),
                          () => {
                              if (selectedInstrumentId === item.id) closeInstrument();
                              renderView();
                              writeUrl(false);
                              view.querySelector<HTMLElement>("#list-title")?.focus();
                              status.textContent = `Removed ${item.symbol} from ${list.name}.`;
                          }
                      ),
            error: (message) => (status.textContent = message),
            benchmark: benchmarkIn(indices),
        });
        rows.select(selectedInstrumentId);
        wrap.replaceChildren(rows.element);
        filling = rows.fill();
    }

    function openInstrument(list: Watchlist, instrument: Summary): void {
        selectedInstrumentId = instrument.id;
        root.classList.add("has-detail");
        rows?.select(instrument.id);
        releasePanel?.();
        releasePanel = renderInstrument(detail, db, instrument, list, () => {
            closeInstrument();
            writeUrl(true);
            view.querySelector<HTMLElement>(`.pick[data-id="${instrument.id}"]`)?.focus();
        });
        detail.querySelector<HTMLElement>("#instrument-title")?.focus();
    }

    function closeInstrument(): void {
        selectedInstrumentId = null;
        releasePanel?.();
        releasePanel = null;
        root.classList.remove("has-detail");
        detail.replaceChildren();
        rows?.select(null);
    }

    try {
        await load(step);
    } catch (error) {
        status.textContent = errorText(error);
    }
    const named = placeInUrl(lists).list;
    selectedKey = named ? listKey(named) : null;
    renderNav();
    renderView();
    readUrl();
    void ticker.fill(indices);
    step("Fetching prices");
    await Promise.race([filling, new Promise((done) => setTimeout(done, PRICE_WAIT_MS))]);
}
