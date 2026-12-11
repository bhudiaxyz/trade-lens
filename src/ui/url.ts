// The signed-in view's address and title: the open watchlist and instrument, ?list=2&symbol=AVGO:NASDAQ, so they can
// be bookmarked and Back and Forward step through them. A query string, not a path: GitHub Pages has no fallback
// to index.html for deeper paths.

import type { InstrumentSummary, Watchlist } from "../data/watchlists";
import { venue } from "./format";

const LIST_PARAM = "list"; // a watchlist id
const SYMBOL_PARAM = "symbol"; // venue(): symbol and exchange
const BASE_TITLE = document.title; // index.html's, read before any view changes it

export type Place = { list: Watchlist | null; item: InstrumentSummary | null };

// What the URL names, among the user's lists: a list that isn't theirs falls back to their first, and an instrument
// that isn't in the list to none.
export function placeInUrl(lists: Watchlist[]): Place {
    const params = new URLSearchParams(location.search);
    const list = lists.find((l) => String(l.id) === params.get(LIST_PARAM)) ?? lists[0] ?? null;
    const item = list?.items.find((i) => venue(i) === params.get(SYMBOL_PARAM)) ?? null;
    return { list, item };
}

// Puts `place` in the URL and title: `push` adds a history entry (the user's own moves, so Back undoes them),
// otherwise the current one is corrected. Other parameters are left alone.
export function writePlace({ list, item }: Place, push: boolean): void {
    const params = new URLSearchParams(location.search);
    if (list) params.set(LIST_PARAM, String(list.id));
    else params.delete(LIST_PARAM);
    if (item) params.set(SYMBOL_PARAM, venue(item));
    else params.delete(SYMBOL_PARAM);
    const query = params.toString().replaceAll("%3A", ":"); // legal in a query, and easier to read
    const url = `${location.pathname}${query ? `?${query}` : ""}${location.hash}`;
    document.title = [item?.symbol, list?.name, BASE_TITLE].filter(Boolean).join(" – ");
    if (url === `${location.pathname}${location.search}${location.hash}`) return;
    if (push) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
}
