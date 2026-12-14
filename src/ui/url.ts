// The signed-in view's address and title: the open watchlist and instrument, ?list=2&symbol=AVGO:NASDAQ (or
// ?list=world-indices for a curated list), so they can be bookmarked and Back and Forward step through them. A query
// string, not a path: GitHub Pages has no fallback to index.html for deeper paths.

import type { InstrumentSummary, Watchlist } from "../data/watchlists";
import { venue } from "./common/format";

const LIST_PARAM = "list"; // listKey()
const SYMBOL_PARAM = "symbol"; // venue(): symbol and exchange
const BASE_TITLE = document.title; // index.html's, read before any view changes it

export type Place = { list: Watchlist | null; item: InstrumentSummary | null };

// A list's identity in the view and the URL: the user's own lists and the curated ones are numbered separately, so a
// curated list goes by its slug and the user's by their id. A slug of digits alone would lose to the user's list
// with that id (their lists come first); the seeded slugs are all words.
export function listKey(list: Watchlist): string {
    return list.slug ?? String(list.id);
}

// What the URL names, among the lists shown: a list that isn't among them falls back to the first, and an instrument
// that isn't in the list to none.
export function placeInUrl(lists: Watchlist[]): Place {
    const params = new URLSearchParams(location.search);
    const list = lists.find((l) => listKey(l) === params.get(LIST_PARAM)) ?? lists[0] ?? null;
    const item = list?.items.find((i) => venue(i) === params.get(SYMBOL_PARAM)) ?? null;
    return { list, item };
}

// The page title: these parts, then the app's name. The panel puts the open instrument's price in front.
export function setTitle(...parts: (string | null | undefined)[]): void {
    document.title = [...parts, BASE_TITLE].filter(Boolean).join(" – ");
}

// Puts `place` in the URL and title: `push` adds a history entry (the user's own moves, so Back undoes them),
// otherwise the current one is corrected. Other parameters are left alone.
export function writePlace({ list, item }: Place, push: boolean): void {
    const params = new URLSearchParams(location.search);
    if (list) params.set(LIST_PARAM, listKey(list));
    else params.delete(LIST_PARAM);
    if (item) params.set(SYMBOL_PARAM, venue(item));
    else params.delete(SYMBOL_PARAM);
    const query = params.toString().replaceAll("%3A", ":"); // legal in a query, and easier to read
    const url = `${location.pathname}${query ? `?${query}` : ""}${location.hash}`;
    setTitle(item?.symbol, list?.name);
    if (url === `${location.pathname}${location.search}${location.hash}`) return;
    if (push) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
}
