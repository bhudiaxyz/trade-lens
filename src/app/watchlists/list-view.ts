// A list's view: its name and quote rows; for the user's own lists also Rename, Delete and a search to add to it
// (instrument-search.ts). A curated list is read only: no rename, delete, search or remove.

import {
    addToWatchlist,
    deleteWatchlist,
    renameWatchlist,
    type Watchlist,
    WATCHLIST_NAME_MAX,
} from "../../data/watchlists";
import { ask } from "../../components/dialog";
import { el } from "../../components/dom";
import { instrumentSearch } from "./instrument-search";
import type { Workspace } from "./shared";

export function renderList(ws: Workspace, list: Watchlist): void {
    const table = el("div", { class: "table-wrap" });
    const title = el("h2", { id: "list-title", tabindex: "-1" }, list.name);
    if (list.slug) {
        ws.view.replaceChildren(el("div", { class: "list-head" }, title), ws.status, table);
        ws.renderTable(table, list);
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
            void ws.change(
                () => renameWatchlist(ws.db, list.id, next),
                () => {
                    ws.renderView();
                    ws.writeUrl(false);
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
            void ws.change(
                () => deleteWatchlist(ws.db, list.id),
                () => {
                    ws.closeInstrument();
                    ws.renderView();
                    ws.writeUrl(false);
                }
            );
        }
    });

    const { form: search, found } = instrumentSearch(ws.db, list.name, ws.status, {
        items: () => ws.selected()?.items ?? [],
        add: (row, done) =>
            ws.change(
                async () => {
                    await addToWatchlist(ws.db, list.id, (await row()).id);
                },
                () => {
                    const now = ws.selected();
                    if (table.isConnected && now) ws.renderTable(table, now);
                    done();
                }
            ),
    });

    ws.view.replaceChildren(
        el("div", { class: "list-head" }, title, el("div", { class: "actions" }, rename, remove)),
        search,
        found,
        ws.status,
        table
    );
    ws.renderTable(table, list);
}
