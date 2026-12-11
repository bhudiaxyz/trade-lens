import type { Client } from "../data/supabase";
import {
    addToWatchlist,
    createWatchlist,
    deleteWatchlist,
    listWatchlists,
    removeFromWatchlist,
    renameWatchlist,
    searchInstruments,
    type Watchlist,
} from "../data/watchlists";
import { el, errorText } from "./dom";

// The signed-in user's watchlists, and a catalogue search to add instruments to them. Re-renders from the database
// after every change.
export async function renderWatchlists(root: HTMLElement, db: Client): Promise<void> {
    const status = el("p", { role: "status", "aria-live": "polite" });
    let lists: Watchlist[];
    try {
        lists = await listWatchlists(db);
    } catch (error) {
        status.textContent = errorText(error);
        root.replaceChildren(status);
        return;
    }

    // Runs a change, then re-renders, or reports the error and leaves the view as it was.
    const change = async (action: () => Promise<void>) => {
        try {
            await action();
            await renderWatchlists(root, db);
        } catch (error) {
            status.textContent = errorText(error);
        }
    };

    const name = el("input", { id: "new-watchlist", name: "name", required: "", maxlength: "80" });
    const create = el(
        "form",
        {},
        el("label", { for: "new-watchlist" }, "New watchlist"),
        name,
        el("button", { type: "submit" }, "Create")
    );
    create.addEventListener("submit", (event) => {
        event.preventDefault();
        void change(() => createWatchlist(db, name.value));
    });

    const sections = lists.map((list) => {
        const rename = el("button", { type: "button" }, "Rename");
        rename.addEventListener("click", () => {
            const next = prompt(`Rename "${list.name}" to:`, list.name);
            if (next && next.trim() !== list.name) void change(() => renameWatchlist(db, list.id, next));
        });
        const remove = el("button", { type: "button" }, "Delete");
        remove.addEventListener("click", () => {
            if (confirm(`Delete the watchlist "${list.name}"?`)) void change(() => deleteWatchlist(db, list.id));
        });

        const items = list.items.map((instrument) => {
            const drop = el(
                "button",
                { type: "button", "aria-label": `Remove ${instrument.symbol} from ${list.name}` },
                "Remove"
            );
            drop.addEventListener("click", () => void change(() => removeFromWatchlist(db, list.id, instrument.id)));
            return el("li", {}, el("strong", {}, instrument.symbol), ` ${instrument.name} `, drop);
        });

        return el(
            "section",
            {},
            el("h3", {}, list.name, " "),
            rename,
            remove,
            items.length ? el("ul", {}, ...items) : el("p", {}, "No instruments yet.")
        );
    });

    root.replaceChildren(
        el("h2", {}, "Watchlists"),
        create,
        status,
        ...sections,
        lists.length ? searchPanel(db, lists, change) : el("p", {}, "Create a watchlist to start adding instruments.")
    );
}

function searchPanel(
    db: Client,
    lists: Watchlist[],
    change: (action: () => Promise<void>) => Promise<void>
): HTMLElement {
    const query = el("input", { type: "search", id: "instrument-search", name: "q", required: "" });
    const results = el("ul");
    const status = el("p", { role: "status", "aria-live": "polite" });
    const form = el(
        "form",
        { role: "search" },
        el("label", { for: "instrument-search" }, "Find an instrument"),
        query,
        el("button", { type: "submit" }, "Search")
    );

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
            const found = await searchInstruments(db, query.value);
            status.textContent = found.length ? `${found.length} found.` : "No instruments match.";
            results.replaceChildren(
                ...found.map((instrument) => {
                    const target = el(
                        "select",
                        { "aria-label": `Watchlist for ${instrument.symbol}` },
                        ...lists.map((list) => el("option", { value: String(list.id) }, list.name))
                    );
                    const add = el("button", { type: "button" }, "Add");
                    add.addEventListener(
                        "click",
                        () => void change(() => addToWatchlist(db, Number(target.value), instrument.id))
                    );
                    const where = instrument.exchange ? ` (${instrument.exchange})` : "";
                    return el(
                        "li",
                        {},
                        el("strong", {}, instrument.symbol),
                        ` ${instrument.name}${where} `,
                        target,
                        add
                    );
                })
            );
        } catch (error) {
            status.textContent = errorText(error);
        }
    });

    return el("section", {}, el("h2", {}, "Add instruments"), form, status, results);
}
