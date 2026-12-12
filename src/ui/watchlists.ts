// The signed-in view: the user's watchlists, the signals screener and the curated market lists down the side, the
// selected one's instruments as quote rows (with a search to add to one of the user's own: the catalogue, then the
// market provider for what it lacks), and the instrument panel for the selected row. Every change re-reads the watchlists from the database. The URL carries the open list and
// instrument (url.ts).

import type { Client } from "../data/supabase";
import {
    addToWatchlist,
    catalogueFound,
    createWatchlist,
    deleteWatchlist,
    listCatalogueWatchlists,
    listIndices,
    listWatchlists,
    removeFromWatchlist,
    renameWatchlist,
    searchInstruments,
    type InstrumentSummary as Summary,
    type Watchlist,
    WATCHLIST_NAME_MAX,
} from "../data/watchlists";
import { type Found, getQuotes, QUOTE_TTL_MS, searchMarket } from "../data/market";
import { ask } from "./dialog";
import { el, errorText } from "./dom";
import { renderInstrument } from "./instrument";
import { savedCompare } from "./preferences";
import { quoteRows, type QuoteRows, recentSignals, SIGNAL_RANGE } from "./quote-rows";
import { listKey, placeInUrl, writePlace } from "./url";

const SEARCH_DELAY_MS = 250; // after the last key, before searching as you type

const SCREENER_SLUG = "signals"; // its ?list= key; a curated list can't take it (see load)

const FALLBACK_BENCHMARK = "SPX"; // for relative strength, when Settings has no default comparison

const PRICE_WAIT_MS = 6000; // the most start-up waits for the first prices before showing the rows without them

// Resolves once the view is ready to show: the lists in, and the first prices (or PRICE_WAIT_MS); `step` names each
// stage for the boot splash.
export async function mountWatchlists(
    root: HTMLElement,
    db: Client,
    step: (label: string) => void = () => {}
): Promise<void> {
    let lists: Watchlist[] = []; // the user's own, then the curated ones
    let selectedKey: string | null = null; // listKey()
    let results: (Summary | Found)[] = []; // a Found is the market provider's, not yet in the catalogue
    let selectedInstrumentId: number | null = null;
    let rows: QuoteRows | null = null;
    let filling: Promise<void> = Promise.resolve(); // the latest rows' first fill
    let releasePanel: (() => void) | null = null;
    // The screener: every instrument in the user's lists with a recent signal, found when it's opened. Read only.
    const screener: Watchlist = { id: 0, slug: SCREENER_SLUG, name: "Recent signals", items: [] };
    let scanned = false;
    let indices: Summary[] = []; // for the relative strength benchmark
    const alive = new AbortController(); // ends with the view (see the refresh timer)

    const nav = el("nav", { class: "lists", "aria-label": "Watchlists" });
    const view = el("section", { class: "list-view", "aria-labelledby": "list-title" });
    const status = el("p", { class: "status", role: "status", "aria-live": "polite" });
    const detail = el("section", { class: "instrument" });
    root.replaceChildren(nav, view, detail);

    // Prices refresh as often as the market cache turns over, while the view is on the page; the timer stops itself
    // once the view is replaced (sign-out rebuilds the page).
    const refresh = setInterval(() => {
        if (!root.isConnected) {
            clearInterval(refresh);
            releasePanel?.();
            alive.abort();
        } else if (!document.hidden) void rows?.fill();
    }, QUOTE_TTL_MS);

    const selected = () => lists.find((list) => listKey(list) === selectedKey) ?? null;

    // The URL follows the selection (url.ts): `push` for the user's own moves, replace for corrections.
    const writeUrl = (push: boolean): void => {
        const list = selected();
        writePlace({ list, item: list?.items.find((i) => i.id === selectedInstrumentId) ?? null }, push);
    };

    // Shows what the URL names: on start-up, and on Back and Forward.
    function readUrl(): void {
        const { list, item } = placeInUrl(lists);
        if (list && listKey(list) !== selectedKey) {
            selectedKey = listKey(list);
            results = [];
            closeInstrument();
            renderNav();
            renderView();
        }
        if (list && item && item.id !== selectedInstrumentId) openInstrument(list, item);
        else if (!item && selectedInstrumentId != null) closeInstrument();
        writeUrl(false);
    }
    addEventListener("popstate", readUrl, { signal: alive.signal });
    // "/" jumps to the search, as on most sites with one, unless the user is already typing somewhere.
    addEventListener(
        "keydown",
        (event) => {
            const typing =
                event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]");
            const search = document.getElementById("instrument-search");
            if (event.key !== "/" || typing || event.ctrlKey || event.metaKey || event.altKey || !search) return;
            event.preventDefault();
            search.focus();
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
        scanned = false; // the lists may have changed
        lists = [...own, ...curated.filter((list) => list.slug !== SCREENER_SLUG), screener]; // last: never the default
        if (!selected()) selectedKey = lists[0] ? listKey(lists[0]) : null;
    }

    // Settings' default comparison, else the S&P 500, if the catalogue has it.
    const benchmark = (): Summary | null =>
        indices.find((i) => i.id === savedCompare()) ?? indices.find((i) => i.symbol === FALLBACK_BENCHMARK) ?? null;

    // Fills the screener: the user's instruments (each once) with a signal in their last few daily bars, the latest
    // signal first.
    async function scan(table: HTMLElement): Promise<void> {
        status.textContent = "Scanning your watchlists for signals…";
        const unique = new Map<number, Summary>();
        for (const list of lists) if (!list.slug) for (const item of list.items) unique.set(item.id, item);
        const items = [...unique.values()];
        try {
            const daily = await getQuotes(db, items, SIGNAL_RANGE);
            const latest = items.flatMap((item, n) => {
                const { pts, recent } = recentSignals(daily[n]);
                return recent.length ? [{ item, t: pts[recent[recent.length - 1].i].t }] : [];
            });
            screener.items = latest.sort((a, b) => b.t - a.t).map((x) => x.item);
            scanned = true;
            renderNav();
            if (selected() !== screener || !table.isConnected) return;
            status.textContent = screener.items.length
                ? ""
                : `No signals in your watchlists' ${items.length} instruments in the last five sessions.`;
            renderTable(table, screener);
            readUrl(); // a bookmarked instrument can open now
        } catch (error) {
            status.textContent = `Signals aren't available: ${errorText(error)}`;
        }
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

    function renderNav(): void {
        // Re-rendering drops focus; put it back on the selected list if it was in here.
        const hadFocus = nav.contains(document.activeElement);
        const pickFor = (list: Watchlist) => {
            const pick = el(
                "button",
                { type: "button", class: "list-pick", "data-id": listKey(list) },
                el("span", {}, list.name),
                list === screener && !scanned
                    ? ""
                    : el(
                          "span",
                          { class: "count", "aria-label": `${list.items.length} instruments` },
                          String(list.items.length)
                      )
            );
            if (listKey(list) === selectedKey) pick.setAttribute("aria-current", "true");
            pick.addEventListener("click", () => {
                selectedKey = listKey(list);
                results = [];
                closeInstrument();
                renderNav();
                renderView();
                writeUrl(true);
            });
            return el("li", {}, pick);
        };
        const own = lists.filter((list) => !list.slug).map(pickFor);
        const curated = lists.filter((list) => list.slug && list !== screener).map(pickFor);

        const name = el("input", {
            id: "new-watchlist",
            name: "name",
            required: "",
            maxlength: String(WATCHLIST_NAME_MAX),
            placeholder: "New watchlist",
        });
        const create = el(
            "form",
            { class: "create" },
            el("label", { for: "new-watchlist", class: "visually-hidden" }, "New watchlist name"),
            name,
            el("button", { type: "submit" }, "Create")
        );
        create.addEventListener("submit", (event) => {
            event.preventDefault();
            const wanted = name.value.trim();
            void change(
                () => createWatchlist(db, wanted),
                () => {
                    const made = lists.find((list) => !list.slug && list.name === wanted);
                    if (made) selectedKey = listKey(made);
                    renderNav();
                    renderView();
                    writeUrl(true);
                }
            );
        });

        nav.replaceChildren(
            el("h2", { id: "own-lists" }, "Watchlists"),
            el("ul", { "aria-labelledby": "own-lists" }, ...own),
            el("h2", { id: "screens" }, "Screens"),
            el("ul", { "aria-labelledby": "screens" }, pickFor(screener)),
            ...(curated.length
                ? [
                      el("h2", { id: "market-lists" }, "Market lists"),
                      el("ul", { "aria-labelledby": "market-lists" }, ...curated),
                  ]
                : []),
            create
        );
        if (hadFocus) nav.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(selectedKey ?? "")}"]`)?.focus();
    }

    function renderView(): void {
        const list = selected();
        if (!list) {
            view.replaceChildren(
                el("h2", { id: "list-title" }, "No watchlists yet"),
                el("p", { class: "empty" }, "Create a watchlist to start following instruments."),
                status
            );
            return;
        }

        if (list === screener) {
            const table = el("div", { class: "table-wrap" });
            view.replaceChildren(
                el("div", { class: "list-head" }, el("h2", { id: "list-title", tabindex: "-1" }, list.name)),
                el(
                    "p",
                    { class: "hint" },
                    "Instruments in your watchlists with a signal in the last five sessions, latest first. Hover over a tag for its signals."
                ),
                status,
                table
            );
            if (scanned) renderTable(table, screener);
            else void scan(table);
            return;
        }

        // A curated list is read only: no rename, delete, search or remove.
        if (list.slug) {
            const table = el("div", { class: "table-wrap" });
            view.replaceChildren(
                el("div", { class: "list-head" }, el("h2", { id: "list-title", tabindex: "-1" }, list.name)),
                status,
                table
            );
            renderTable(table, list);
            return;
        }

        const rename = el("button", { type: "button", class: "quiet" }, "Rename");
        rename.addEventListener("click", async () => {
            const [next] =
                (await ask({
                    title: "Rename watchlist",
                    fields: [{ label: "Name", value: list.name, maxlength: WATCHLIST_NAME_MAX }],
                    action: "Rename",
                })) ?? [];
            if (next && next !== list.name)
                void change(
                    () => renameWatchlist(db, list.id, next),
                    () => {
                        renderView();
                        writeUrl(false);
                    }
                );
        });
        const remove = el("button", { type: "button", class: "quiet danger" }, "Delete");
        remove.addEventListener("click", async () => {
            const sure = await ask({
                title: `Delete ${list.name}?`,
                message: "The watchlist goes for good. Its instruments stay in the catalogue.",
                action: "Delete",
            });
            if (sure != null) {
                void change(
                    () => deleteWatchlist(db, list.id),
                    () => {
                        closeInstrument();
                        renderView();
                        writeUrl(false);
                    }
                );
            }
        });

        const query = el("input", {
            type: "search",
            id: "instrument-search",
            name: "q",
            required: "",
            placeholder: "Symbol or name (press /)",
            "aria-keyshortcuts": "/",
        });
        const found = el("ul", { class: "results" });
        const search = el(
            "form",
            { class: "search", role: "search" },
            el(
                "label",
                { for: "instrument-search", class: "visually-hidden" },
                `Find instruments to add to ${list.name}`
            ),
            query,
            el("button", { type: "submit" }, "Search")
        );
        let searches = 0; // only the latest search's results are shown
        let typing = 0;
        const runSearch = async (): Promise<void> => {
            const q = query.value.trim();
            const mine = ++searches;
            const current = () => mine === searches && found.isConnected;
            try {
                let hits: (Summary | Found)[] = q ? await searchInstruments(db, q) : [];
                if (q && !hits.length && current()) {
                    status.textContent = `Searching Yahoo Finance for "${q}"…`;
                    hits = await searchMarket(db, q);
                }
                if (!current()) return;
                results = hits;
                status.textContent = !q || hits.length ? "" : `Nothing matches "${q}".`;
                renderResults(found, list.id);
            } catch (error) {
                if (current()) status.textContent = errorText(error);
            }
        };
        query.addEventListener("input", () => {
            clearTimeout(typing);
            typing = window.setTimeout(runSearch, SEARCH_DELAY_MS);
        });
        search.addEventListener("submit", (event) => {
            event.preventDefault();
            clearTimeout(typing);
            void runSearch();
        });

        const table = el("div", { class: "table-wrap" });
        view.replaceChildren(
            el(
                "div",
                { class: "list-head" },
                el("h2", { id: "list-title", tabindex: "-1" }, list.name),
                el("div", { class: "actions" }, rename, remove)
            ),
            search,
            found,
            status,
            table
        );
        renderResults(found, list.id);
        renderTable(table, list);
    }

    function renderResults(found: HTMLUListElement, listId: number): void {
        const list = lists.find((l) => !l.slug && l.id === listId);
        if (!list) return;
        const have = new Set(list.items.map((item) => item.id));
        // A Found has no id yet; it's already listed if a row has its symbol, as either form.
        const listed = (r: Summary | Found) =>
            "id" in r ? have.has(r.id) : list.items.some((i) => i.symbol === r.symbol || i.symbol_alt === r.symbol);
        found.replaceChildren(
            ...results.map((instrument) => {
                const add = el("button", { type: "button", class: "primary small" }, "Add");
                if (listed(instrument)) {
                    add.textContent = "Added";
                    add.disabled = true;
                }
                add.addEventListener("click", () => {
                    add.disabled = true; // until the list re-renders; a second click would add it twice
                    void change(
                        async () => {
                            const row = "id" in instrument ? instrument : await catalogueFound(db, instrument);
                            results = results.map((r) => (r === instrument ? row : r));
                            await addToWatchlist(db, listId, row.id);
                        },
                        () => {
                            const table = view.querySelector<HTMLDivElement>(".table-wrap");
                            const now = selected();
                            if (table && now) renderTable(table, now);
                            renderResults(found, listId);
                            status.textContent = `Added ${instrument.symbol} to ${list.name}.`;
                        }
                    ).finally(() => (add.disabled = false)); // a success has replaced this button by now
                });
                return el(
                    "li",
                    {},
                    el("span", { class: "symbol" }, instrument.symbol),
                    el("span", { class: "name" }, instrument.name),
                    el("span", { class: "venue" }, instrument.exchange || instrument.kind),
                    add
                );
            })
        );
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
            benchmark: benchmark(),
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
        releasePanel = renderInstrument(detail, db, instrument, list.name, () => {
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
    step("Fetching prices");
    await Promise.race([filling, new Promise((done) => setTimeout(done, PRICE_WAIT_MS))]);
}
