// A watchlist's instruments as quote rows (symbol and name, today's sparkline, price and move, and a remove button,
// none for a curated list, which is read only) or as one of the other views in this folder, under a bar that switches
// between them and sorts the rows by the day's move, and a line with the list's breadth and a CSV export.
// The rows render at once; fill() puts the prices in when they arrive, and again on each refresh. The first fill
// also fetches a year of daily bars: the rows' signal tags, relative strength against a benchmark index, period
// returns and the other views come from them. Later fills flash a price that moved. Each row is built and filled in
// by rows.ts.

import type { Client } from "../../data/supabase";
import { getDetail, getQuotes } from "../../data/market";
import type { InstrumentSummary, Watchlist } from "../../data/watchlists";
import { button, el, errorText, toggles } from "../../components/dom";
import { LOCALE_CHANGED } from "../../state/preferences";
import { breadth } from "./breadth";
import { calendarTable } from "./calendar";
import { correlationMatrix } from "./correlation";
import { downloadCsv } from "./csv";
import { heatmap } from "./heatmap";
import { returnsTable } from "./returns";
import { quoteSlot, showPrice, showSignals, showStrength } from "./rows";
import { DAILY_RANGE, dailyStats, recentSignals } from "../../analysis/daily";

const EVENT_FETCHES = 4; // the calendar's detail requests at once, so a long list doesn't flood the market function

type Order = "list" | "gainers" | "losers" | "strength";

type View = "quotes" | "returns" | "heatmap" | "correlation" | "calendar";

const ORDERS: readonly [Order, string][] = [
    ["list", "List order"],
    ["gainers", "Top gainers"],
    ["losers", "Top losers"],
    ["strength", "Strongest"],
];

const VIEWS: readonly [View, string][] = [
    ["quotes", "Quotes"],
    ["returns", "Returns"],
    ["heatmap", "Heatmap"],
    ["correlation", "Correlation"],
    ["calendar", "Calendar"],
];

let order: Order = "list"; // for the session, across lists
let view: View = "quotes";

export interface QuoteRows {
    element: HTMLElement;
    fill(): Promise<void>;
    select(id: number | null): void; // marks the row whose instrument is open
}

export function quoteRows(
    db: Client,
    list: Watchlist,
    on: {
        open: (item: InstrumentSummary) => void;
        remove?: (item: InstrumentSummary) => void; // left out for a read-only list
        error: (message: string) => void;
        benchmark?: InstrumentSummary | null; // the index for relative strength
    }
): QuoteRows {
    if (!list.items.length) {
        return {
            element: el(
                "p",
                { class: "empty" },
                on.remove ? `${list.name} is empty. Search above to add instruments.` : `${list.name} is empty.`
            ),
            fill: async () => {},
            select: () => {},
        };
    }
    const bench = on.benchmark ?? null;

    const slots = list.items.map((item) => quoteSlot(item, list.name, on.open, on.remove));
    const rows = slots.map((s) => s.row);

    const ul = el("ul", { class: "quote-rows", "aria-label": `Instruments in ${list.name}` }, ...rows);
    const body = el("div", { class: "list-body" });
    const breadthLine = el("p", { class: "breadth" });
    let selected: number | null = null;
    let daily = false; // the daily bars are in

    // Moving a focused row out and back in drops its focus, so it's put back.
    function arrange(): void {
        const focused = document.activeElement;
        const rank = (i: number) =>
            (order === "strength" ? slots[i].stat.rs : slots[i].stat.change) ??
            (order === "losers" ? Infinity : -Infinity);
        const at = rows.map((_, i) => i);
        if (order === "gainers" || order === "strength") at.sort((a, b) => rank(b) - rank(a));
        if (order === "losers") at.sort((a, b) => rank(a) - rank(b));
        ul.append(...at.map((i) => rows[i]));
        if (focused instanceof HTMLElement && ul.contains(focused)) focused.focus();
    }
    const sorter = toggles(
        "Sort by",
        ORDERS,
        (o) => o === order,
        (o) => {
            order = o;
            arrange();
        }
    );
    sorter.group.classList.add("sort-bar", "small");

    const mark = () => {
        for (const b of body.querySelectorAll<HTMLElement>("button[data-id]"))
            b.toggleAttribute("aria-current", b.dataset.id === String(selected));
    };

    // The quote rows stay one element across views, so their prices keep filling while another view is up.
    function render(): void {
        const stats = slots.map((s) => s.stat);
        sorter.group.hidden = view !== "quotes";
        breadthLine.textContent = breadth(stats);
        if (view === "quotes") body.replaceChildren(ul);
        else if (view === "returns") body.replaceChildren(returnsTable(stats, on.open, daily));
        else if (view === "heatmap") body.replaceChildren(heatmap(stats, on.open, daily));
        else if (view === "calendar") {
            if (!dated) void loadEvents();
            body.replaceChildren(calendarTable(stats, on.open, dated === "done"));
        } else body.replaceChildren(correlationMatrix(stats, daily));
        mark();
    }
    const views = toggles(
        "View",
        VIEWS,
        (v) => v === view,
        (v) => {
            view = v;
            render();
        }
    );
    views.group.classList.add("view-bar", "small");
    const csv = button(
        "Export CSV",
        () =>
            downloadCsv(
                list.name,
                slots.map((s) => s.stat),
                bench?.symbol ?? null
            ),
        "quiet small"
    );

    // Once per list: daily bars change once a day, so the minute refresh doesn't repeat this. Optional, so a failure
    // leaves the rows untagged and the other views without returns.
    let tagged = false;
    async function tag(): Promise<void> {
        tagged = true;
        const items = slots.map((s) => s.stat.item);
        const bars = await getQuotes(db, bench ? [...items, bench] : items, DAILY_RANGE).catch(() => []);
        const benchPts = bench ? recentSignals(bars[items.length] ?? null).pts : [];
        slots.forEach((slot, n) => {
            const d = bars[n];
            const { pts, recent } = recentSignals(d ?? null);
            const s = slot.stat;
            s.daily = pts;
            Object.assign(
                s,
                dailyStats(pts, d?.quote, Boolean(d?.series.h), bench && s.item.id !== bench.id ? benchPts : null)
            );
            if (bench) showStrength(slot, bench);
            if (d) showSignals(slot, recent, pts, d.quote.timezone);
        });
        daily = true;
        if (order === "strength") arrange();
        render();
    }

    // Once per list, when the calendar is first opened: each instrument's stats, a few requests at a time.
    let dated: "loading" | "done" | null = null;
    async function loadEvents(): Promise<void> {
        dated = "loading";
        const queue = [...slots];
        const worker = async () => {
            for (let slot = queue.shift(); slot; slot = queue.shift())
                slot.stat.events = await getDetail(db, slot.stat.item, "1d").then(
                    (d) => d.stats,
                    () => null
                );
        };
        await Promise.all(Array.from({ length: EVENT_FETCHES }, worker));
        dated = "done";
        if (view === "calendar") render();
    }

    async function fill(): Promise<void> {
        try {
            const quotes = await getQuotes(
                db,
                slots.map((s) => s.stat.item)
            );
            slots.forEach((slot, i) => showPrice(slot, quotes[i]));
            if (order !== "list") arrange();
            // The other views redraw with the new moves; the correlation matrix uses only daily bars.
            if (view === "quotes" || view === "correlation" || view === "calendar")
                breadthLine.textContent = breadth(slots.map((s) => s.stat));
            else render();
            if (!tagged) void tag();
        } catch (error) {
            on.error(`Prices aren't available: ${errorText(error)}`);
            for (const slot of slots) if (slot.last.textContent === "…") slot.last.textContent = "—";
        }
    }

    // A new date format re-dates the tags' tooltips and the views; rows taken off the page stop listening.
    const relocale = () => {
        if (!body.isConnected) return removeEventListener(LOCALE_CHANGED, relocale);
        for (const slot of slots) slot.retitle?.();
        render();
    };
    addEventListener(LOCALE_CHANGED, relocale);

    render();
    return {
        element: el(
            "div",
            {},
            el("div", { class: "list-bar" }, views.group, sorter.group),
            el("div", { class: "list-tools" }, breadthLine, csv),
            body
        ),
        fill,
        select: (id) => {
            selected = id;
            slots.forEach((s) => s.pick.toggleAttribute("aria-current", s.stat.item.id === id));
            mark();
        },
    };
}
