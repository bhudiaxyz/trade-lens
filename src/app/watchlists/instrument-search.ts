// The search above one of the user's own watchlists. It searches as you type: the catalogue first, then the market
// provider for what the catalogue lacks. Add puts a result in the list; a provider's find joins the catalogue first
// (catalogueFound). A result already in the list shows Added.

import { type Found, searchMarket } from "../../data/market";
import type { Client } from "../../data/supabase";
import { catalogueFound, type InstrumentSummary as Summary, searchInstruments } from "../../data/watchlists";
import { button, el, errorText, searchBox } from "../../components/dom";

export const SEARCH_ID = "instrument-search"; // the field, which "/" focuses (app/watchlists/index.ts)

const SEARCH_DELAY_MS = 250; // after the last key, before searching as you type

// `items` reads the list's instruments as they are now. `add` runs the addition (`row` resolves the instrument,
// adding a provider's find to the catalogue) as one of the view's changes, and calls `done` once the list has it.
export function instrumentSearch(
    db: Client,
    listName: string,
    status: HTMLElement,
    on: {
        items: () => Summary[];
        add: (row: () => Promise<Summary>, done: () => void) => Promise<void>;
    }
): { form: HTMLFormElement; found: HTMLUListElement } {
    let results: (Summary | Found)[] = []; // a Found is the market provider's, not yet in the catalogue
    let searches = 0; // only the latest search's results are shown
    let typing = 0;

    const query = el("input", {
        type: "search",
        id: SEARCH_ID,
        name: "q",
        required: "",
        placeholder: "Symbol or name (press /)",
        "aria-keyshortcuts": "/",
    });
    const found = el("ul", { class: "results" });
    const form = el(
        "form",
        { class: "search", role: "search" },
        el("label", { for: SEARCH_ID, class: "visually-hidden" }, `Find instruments to add to ${listName}`),
        searchBox(query),
        el("button", { type: "submit" }, "Search")
    );

    function render(): void {
        const items = on.items();
        const have = new Set(items.map((item) => item.id));
        // A Found has no id yet; it's already listed if a row has its symbol, as either form.
        const listed = (r: Summary | Found) =>
            "id" in r ? have.has(r.id) : items.some((i) => i.symbol === r.symbol || i.symbol_alt === r.symbol);
        found.replaceChildren(
            ...results.map((hit) => {
                const add = button(
                    "Add",
                    () => {
                        add.disabled = true; // until the list re-renders; a second click would add it twice
                        const row = async () => {
                            const summary = "id" in hit ? hit : await catalogueFound(db, hit);
                            results = results.map((r) => (r === hit ? summary : r));
                            return summary;
                        };
                        void on
                            .add(row, () => {
                                render();
                                status.textContent = `Added ${hit.symbol} to ${listName}.`;
                            })
                            .finally(() => (add.disabled = false)); // a success has replaced this button by now
                    },
                    "primary small"
                );
                if (listed(hit)) {
                    add.textContent = "Added";
                    add.disabled = true;
                }
                return el(
                    "li",
                    {},
                    el("span", { class: "symbol" }, hit.symbol),
                    el("span", { class: "name" }, hit.name),
                    el("span", { class: "venue" }, hit.exchange || hit.kind),
                    add
                );
            })
        );
    }

    async function run(): Promise<void> {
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
            render();
        } catch (error) {
            if (current()) status.textContent = errorText(error);
        }
    }

    query.addEventListener("input", () => {
        clearTimeout(typing);
        typing = window.setTimeout(run, SEARCH_DELAY_MS);
    });
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        clearTimeout(typing);
        void run();
    });
    return { form, found };
}
