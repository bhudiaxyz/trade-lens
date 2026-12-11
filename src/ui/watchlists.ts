// The signed-in view: the user's watchlists down the side, the selected one's instruments as quote rows with a
// catalogue search to add to it, and the instrument panel for the selected row. Every change re-reads the
// watchlists from the database. The URL carries the open list and instrument (url.ts).

import type { Client } from "../data/supabase";
import {
    addToWatchlist,
    createWatchlist,
    deleteWatchlist,
    listWatchlists,
    removeFromWatchlist,
    renameWatchlist,
    searchInstruments,
    type InstrumentSummary as Summary,
    type Watchlist,
    WATCHLIST_NAME_MAX,
} from "../data/watchlists";
import { QUOTE_TTL_MS } from "../data/market";
import { ask } from "./dialog";
import { el, errorText } from "./dom";
import { renderInstrument } from "./instrument";
import { quoteRows, type QuoteRows } from "./quote-rows";
import { placeInUrl, writePlace } from "./url";

export function mountWatchlists(root: HTMLElement, db: Client): void {
    let lists: Watchlist[] = [];
    let selectedId: number | null = null;
    let results: Summary[] = [];
    let selectedInstrumentId: number | null = null;
    let rows: QuoteRows | null = null;
    let releasePanel: (() => void) | null = null;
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

    const selected = () => lists.find((list) => list.id === selectedId) ?? null;

    // The URL follows the selection (url.ts): `push` for the user's own moves, replace for corrections.
    const writeUrl = (push: boolean): void => {
        const list = selected();
        writePlace({ list, item: list?.items.find((i) => i.id === selectedInstrumentId) ?? null }, push);
    };

    // Shows what the URL names: on start-up, and on Back and Forward.
    function readUrl(): void {
        const { list, item } = placeInUrl(lists);
        if (list && list.id !== selectedId) {
            selectedId = list.id;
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

    async function load(): Promise<void> {
        lists = await listWatchlists(db);
        if (!selected()) selectedId = lists[0]?.id ?? null;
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
        const items = lists.map((list) => {
            const pick = el(
                "button",
                { type: "button", class: "list-pick", "data-id": String(list.id) },
                el("span", {}, list.name),
                el(
                    "span",
                    { class: "count", "aria-label": `${list.items.length} instruments` },
                    String(list.items.length)
                )
            );
            if (list.id === selectedId) pick.setAttribute("aria-current", "true");
            pick.addEventListener("click", () => {
                selectedId = list.id;
                results = [];
                closeInstrument();
                renderNav();
                renderView();
                writeUrl(true);
            });
            return el("li", {}, pick);
        });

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
                    selectedId = lists.find((list) => list.name === wanted)?.id ?? selectedId;
                    renderNav();
                    renderView();
                    writeUrl(true);
                }
            );
        });

        nav.replaceChildren(el("h2", {}, "Watchlists"), el("ul", {}, ...items), create);
        if (hadFocus) nav.querySelector<HTMLButtonElement>(`[data-id="${selectedId}"]`)?.focus();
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
            placeholder: "Symbol or name",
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
        search.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                results = await searchInstruments(db, query.value);
                status.textContent = results.length ? "" : `Nothing in the catalogue matches "${query.value.trim()}".`;
                renderResults(found, list.id);
            } catch (error) {
                status.textContent = errorText(error);
            }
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
        const list = lists.find((l) => l.id === listId);
        if (!list) return;
        const have = new Set(list.items.map((item) => item.id));
        found.replaceChildren(
            ...results.map((instrument) => {
                const add = el("button", { type: "button", class: "primary small" }, "Add");
                if (have.has(instrument.id)) {
                    add.textContent = "Added";
                    add.disabled = true;
                }
                add.addEventListener(
                    "click",
                    () =>
                        void change(
                            () => addToWatchlist(db, listId, instrument.id),
                            () => {
                                const table = view.querySelector<HTMLDivElement>(".table-wrap");
                                const now = selected();
                                if (table && now) renderTable(table, now);
                                renderResults(found, listId);
                                status.textContent = `Added ${instrument.symbol} to ${list.name}.`;
                            }
                        )
                );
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
            remove: (item) =>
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
        });
        rows.select(selectedInstrumentId);
        wrap.replaceChildren(rows.element);
        void rows.fill();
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

    void (async () => {
        try {
            await load();
        } catch (error) {
            status.textContent = errorText(error);
        }
        selectedId = placeInUrl(lists).list?.id ?? null;
        renderNav();
        renderView();
        readUrl();
    })();
}
