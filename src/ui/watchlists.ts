// The signed-in view: a strip of index quotes across the top; the user's watchlists, the signals screener and the
// curated market lists down the side; the selected one's instruments as quote rows (with a search to add to one of
// the user's own: the catalogue, then the market provider for what it lacks); and the instrument panel for the
// selected row. Every change re-reads the watchlists from the database. The URL carries the open list and instrument
// (url.ts).

import type { Client } from "../data/supabase";
import {
    addToWatchlist,
    createWatchlist,
    deleteWatchlist,
    listCatalogueWatchlists,
    listIndices,
    listWatchlists,
    removeFromWatchlist,
    renameWatchlist,
    type InstrumentSummary as Summary,
    type Watchlist,
    WATCHLIST_NAME_MAX,
} from "../data/watchlists";
import { getQuotes, QUOTE_TTL_MS } from "../data/market";
import { SIGNAL_NAMES, type SignalKind } from "../analysis/signals";
import { clamp } from "../core/math";
import { ask } from "./dialog";
import { button, el, errorText, statusLine, toggles, typing } from "./dom";
import { renderInstrument } from "./instrument/panel";
import { instrumentSearch, SEARCH_ID } from "./instrument-search";
import { benchmarkIn } from "./preferences";
import { indexTicker } from "./ticker";
import { DAILY_RANGE, quoteRows, type QuoteRows, RECENT_BARS, recentSignals, strength } from "./quote-rows";
import { listKey, placeInUrl, writePlace } from "./url";

const SCREENER_SLUG = "signals"; // its ?list= key; a curated list can't take it (see load)

const PRICE_WAIT_MS = 6000; // the most start-up waits for the first prices before showing the rows without them

const NEAR_52W = 0.02; // the screener's "near a 52-week high or low": within this share of it

const LEADER_SHARE = 0.25; // the screener's leaders: this top share by relative strength, if ahead of the benchmark

// What the screener can pick out: the signal kinds, prices near their 52-week extremes, and the strongest.
type Screen = SignalKind | "high" | "low" | "leader";

const SCREENS: readonly [Screen, string][] = [
    ...SIGNAL_NAMES,
    ["high", "Near 52-week high"],
    ["low", "Near 52-week low"],
    ["leader", "Leaders"],
];

const screensOn = new Set<Screen>(); // for the session; none on shows every hit

// Resolves once the view is ready to show: the lists in, and the first prices (or PRICE_WAIT_MS); `step` names each
// stage for the boot splash.
export async function mountWatchlists(
    root: HTMLElement,
    db: Client,
    step: (label: string) => void = () => {}
): Promise<void> {
    let lists: Watchlist[] = []; // the user's own, then the curated ones
    let selectedKey: string | null = null; // listKey()
    let selectedInstrumentId: number | null = null;
    let rows: QuoteRows | null = null;
    let filling: Promise<void> = Promise.resolve(); // the latest rows' first fill
    let releasePanel: (() => void) | null = null;
    // The screener: every instrument in the user's lists with a recent signal or near a 52-week extreme, found when
    // it's opened, with what it was found for. Read only.
    const screener: Watchlist = { id: 0, slug: SCREENER_SLUG, name: "Screener", items: [] };
    const hits = new Map<number, Set<Screen>>();
    let scanned = false;
    let indices: Summary[] = []; // for the relative strength benchmark
    const alive = new AbortController(); // ends with the view (see the refresh timer)

    const ticker = indexTicker(db);
    const nav = el("nav", { class: "lists", "aria-label": "Watchlists" });
    const view = el("section", { class: "list-view", "aria-labelledby": "list-title" });
    const status = statusLine();
    const detail = el("section", { class: "instrument" });
    root.replaceChildren(nav, view, detail);
    root.before(ticker.element);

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
            closeInstrument();
            renderNav();
            renderView();
        }
        if (list && item && item.id !== selectedInstrumentId) openInstrument(list, item);
        else if (!item && selectedInstrumentId != null) closeInstrument();
        writeUrl(false);
    }
    addEventListener("popstate", readUrl, { signal: alive.signal });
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
        scanned = false; // the lists may have changed
        lists = [...own, ...curated.filter((list) => list.slug !== SCREENER_SLUG), screener]; // last: never the default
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

    // The screener's instruments for the screens that are on (all of them when none is).
    const screened = (): Watchlist => ({
        ...screener,
        items: screener.items.filter(
            (i) => !screensOn.size || [...(hits.get(i.id) ?? [])].some((h) => screensOn.has(h))
        ),
    });

    // Fills the screener: the user's instruments (each once) with a signal in their last few daily bars, a price near
    // its 52-week high or low, or relative strength in the top LEADER_SHARE (and ahead of the benchmark); the latest
    // signal first.
    async function scan(table: HTMLElement): Promise<void> {
        status.textContent = "Scanning your watchlists for signals…";
        const unique = new Map<number, Summary>();
        for (const list of lists) if (!list.slug) for (const item of list.items) unique.set(item.id, item);
        const items = [...unique.values()];
        try {
            const bench = benchmarkIn(indices);
            const daily = await getQuotes(db, bench ? [...items, bench] : items, DAILY_RANGE);
            const benchPts = bench ? recentSignals(daily[items.length]).pts : [];
            const rs = items.map((item, n) => {
                const pts = recentSignals(daily[n]).pts;
                return bench && item.id !== bench.id && pts.length > 1 && benchPts.length > 1
                    ? strength(pts, benchPts)
                    : null;
            });
            const ranked = rs.filter((r): r is number => r != null).sort((a, b) => b - a);
            const cut = ranked[Math.max(0, Math.ceil(ranked.length * LEADER_SHARE) - 1)];
            hits.clear();
            const latest = items.flatMap((item, n) => {
                const { pts, recent } = recentSignals(daily[n]);
                const q = daily[n]?.quote;
                const found = new Set<Screen>(recent.map((s) => s.kind));
                if (q?.price != null && q.fiftyTwoWeekHigh && q.price >= q.fiftyTwoWeekHigh * (1 - NEAR_52W))
                    found.add("high");
                if (q?.price != null && q.fiftyTwoWeekLow && q.price <= q.fiftyTwoWeekLow * (1 + NEAR_52W))
                    found.add("low");
                const r = rs[n];
                if (r != null && cut != null && r > 0 && r >= cut) found.add("leader");
                if (!found.size) return [];
                hits.set(item.id, found);
                return [{ item, t: recent.length ? pts[recent[recent.length - 1].i].t : 0 }];
            });
            screener.items = latest.sort((a, b) => b.t - a.t).map((x) => x.item);
            scanned = true;
            renderNav();
            if (selected() !== screener || !table.isConnected) return;
            status.textContent = screener.items.length
                ? ""
                : `Nothing in your watchlists' ${items.length} instruments to show: no signals in the last ${RECENT_BARS} sessions, none near a 52-week high or low, and no leaders.`;
            renderTable(table, screened());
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
            const filters = toggles(
                "Screens",
                SCREENS,
                (s) => screensOn.has(s),
                (s) => {
                    if (!screensOn.delete(s)) screensOn.add(s);
                    if (scanned) renderTable(table, screened());
                }
            );
            filters.group.classList.add("screens", "small");
            view.replaceChildren(
                el("div", { class: "list-head" }, el("h2", { id: "list-title", tabindex: "-1" }, list.name)),
                el(
                    "p",
                    { class: "hint" },
                    `Instruments in your watchlists with a signal in the last ${RECENT_BARS} sessions, within ${NEAR_52W * 100}% of a 52-week high or low, or among the strongest quarter against the benchmark (leaders); latest signal first. Pick screens to narrow it down; hover over a tag for its signals.`
                ),
                filters.group,
                status,
                table
            );
            if (scanned) renderTable(table, screened());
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

        const { form: search, found } = instrumentSearch(db, list.name, status, {
            items: () => selected()?.items ?? [],
            add: (row, done) =>
                change(
                    async () => {
                        await addToWatchlist(db, list.id, (await row()).id);
                    },
                    () => {
                        const table = view.querySelector<HTMLDivElement>(".table-wrap");
                        const now = selected();
                        if (table && now) renderTable(table, now);
                        done();
                    }
                ),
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
        renderTable(table, list);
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
