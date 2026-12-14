// The rail down the side: the user's watchlists, the screener and the curated market lists, each with its count, the
// selected one marked; and a form to create a watchlist.

import { createWatchlist, type Watchlist, WATCHLIST_NAME_MAX } from "../../data/watchlists";
import { el } from "../../components/dom";
import { listKey } from "../../state/url";
import type { Workspace } from "./shared";

// `screener` and `scanned`: its count shows only once it's been worked out.
export function renderRail(nav: HTMLElement, ws: Workspace, screener: Watchlist, scanned: boolean): void {
    // Re-rendering drops focus; put it back on the selected list if it was in here.
    const hadFocus = nav.contains(document.activeElement);
    const current = ws.selected();
    const selectedKey = current ? listKey(current) : null;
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
        pick.addEventListener("click", () => ws.select(list));
        return el("li", {}, pick);
    };
    const own = ws
        .lists()
        .filter((list) => !list.slug)
        .map(pickFor);
    const curated = ws
        .lists()
        .filter((list) => list.slug && list !== screener)
        .map(pickFor);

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
        void ws.change(
            () => createWatchlist(ws.db, wanted),
            () => {
                const made = ws.lists().find((list) => !list.slug && list.name === wanted);
                if (made) ws.select(made);
                else ws.renderView();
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
