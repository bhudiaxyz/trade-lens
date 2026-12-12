// A watchlist's instruments as quote rows: symbol and name, today's sparkline, price and move, and a remove button
// (none for a curated list, which is read only), under a bar that sorts them by the day's move.
// The rows render at once; fill() puts the prices in when they arrive, and again on each refresh. The first fill
// also tags rows with signals from the last few daily bars, and gives each its relative strength against a benchmark
// index; later fills flash a price that moved.

import type { Client } from "../data/supabase";
import { getQuotes, type Priced, type Range } from "../data/market";
import { isIntraday, rebase } from "../analysis/indicators";
import { type Signal, SIGNAL_CODES, signalLabel, signals } from "../analysis/signals";
import type { InstrumentSummary, Watchlist } from "../data/watchlists";
import { type Point, points } from "./charts/shared";
import { moveBadge, sparkline } from "./charts/sparkline";
import { el, errorText, toggles } from "./dom";
import { chartDate, direction, percent, price } from "./format";

export const SIGNAL_RANGE: Range = "6mo"; // daily bars, enough for SMA 50 and MACD to warm up

const RECENT_BARS = 5; // a week of sessions

const RS_BARS = 63; // about three months of sessions, for relative strength

type Order = "list" | "gainers" | "losers";

const ORDERS: readonly [Order, string][] = [
    ["list", "List order"],
    ["gainers", "Top gainers"],
    ["losers", "Top losers"],
];

let order: Order = "list"; // for the session, across lists

export interface QuoteRows {
    element: HTMLElement;
    fill(): Promise<void>;
    select(id: number | null): void; // marks the row whose instrument is open
}

type Slot = {
    pick: HTMLElement;
    spark: HTMLElement;
    last: HTMLElement;
    move: HTMLElement;
    tag: HTMLElement;
    rs: HTMLElement;
    item: InstrumentSummary;
    price: number | null; // the last fill's
    change: number | null; // the day's move, as a fraction
};

// The daily bars and the signals in their last RECENT_BARS; none for intraday bars (from a function deployed before
// ranges were accepted), which aren't what the tags and the screener describe.
export function recentSignals(d: Priced | null): { pts: Point[]; recent: Signal[] } {
    const pts = d ? points(d.series) : [];
    if (pts.length < 2 || isIntraday(pts.map((p) => p.t))) return { pts, recent: [] };
    const all = signals(
        pts.map((p) => p.c),
        pts.map((p) => p.v)
    );
    return { pts, recent: all.filter((s) => s.i >= pts.length - RECENT_BARS) };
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

    const slots: Slot[] = list.items.map((item) => {
        const spark = el("span", { class: "spark-slot" });
        const last = el("span", { class: "last" }, "…");
        const move = el("span", { class: "move flat" });
        const tag = el("span", { class: "signal-tag", hidden: "" });
        const rs = el("span", { class: "rs", hidden: "" });
        const pick = el(
            "button",
            { type: "button", class: "pick", "data-id": String(item.id) },
            el(
                "span",
                { class: "id" },
                el("span", { class: "symbol" }, item.symbol, tag),
                el("span", { class: "name" }, item.name)
            ),
            spark,
            el("span", { class: "px" }, last, move, rs)
        );
        pick.addEventListener("click", () => on.open(item));
        return { pick, spark, last, move, tag, rs, item, price: null, change: null };
    });

    const rows = slots.map((slot) => {
        const remove = on.remove;
        if (!remove) return el("li", { class: "quote-row" }, slot.pick);
        const drop = el(
            "button",
            {
                type: "button",
                class: "quiet drop",
                "aria-label": `Remove ${slot.item.symbol} from ${list.name}`,
                title: "Remove",
            },
            "×"
        );
        drop.addEventListener("click", () => remove(slot.item));
        return el("li", { class: "quote-row" }, slot.pick, drop);
    });

    const ul = el("ul", { class: "quote-rows", "aria-label": `Instruments in ${list.name}` }, ...rows);

    // Moving a focused row out and back in drops its focus, so it's put back.
    function arrange(): void {
        const focused = document.activeElement;
        const rank = (i: number) => slots[i].change ?? (order === "gainers" ? -Infinity : Infinity);
        const at = rows.map((_, i) => i);
        if (order === "gainers") at.sort((a, b) => rank(b) - rank(a));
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
    sorter.group.classList.add("sort-bar");

    // Relative strength: the move over RS_BARS against the benchmark's over the same days, as a fraction (0.05 is
    // 5% ahead of it).
    function strength(pts: Point[], bench: Point[]): number | null {
        const run = pts.slice(-RS_BARS - 1);
        const { line } = rebase(
            run.map((p) => p.t),
            run.map((p) => p.c),
            bench.map((p) => p.t),
            bench.map((p) => p.c)
        );
        const b = line[line.length - 1];
        return run.length > 1 && b ? run[run.length - 1].c / b - 1 : null;
    }

    // Once per list: daily signals and strength change once a day, so the minute refresh doesn't repeat this.
    // Optional, so a failure leaves the rows untagged.
    let tagged = false;
    async function tag(): Promise<void> {
        tagged = true;
        const bench = on.benchmark ?? null;
        const items = slots.map((s) => s.item);
        const daily = await getQuotes(db, bench ? [...items, bench] : items, SIGNAL_RANGE).catch(() => []);
        const benchPts = bench ? recentSignals(daily[items.length] ?? null).pts : [];
        slots.forEach((slot, n) => {
            const d = daily[n];
            const { pts, recent } = recentSignals(d ?? null);
            const rs = bench && benchPts.length > 1 && slot.item.id !== bench.id ? strength(pts, benchPts) : null;
            if (bench && rs != null && pts.length > 1 && !isIntraday(pts.map((p) => p.t))) {
                slot.rs.className = `rs ${direction(1, 1 + rs)}`;
                slot.rs.textContent = `3M ${percent(rs)} vs ${bench.symbol}`;
                slot.rs.title = `Relative strength: ${slot.item.symbol}'s move over three months against ${bench.symbol}'s`;
                slot.rs.hidden = false;
            }
            if (!d || !recent.length) return;
            const when = chartDate(d.quote.timezone ?? undefined, false);
            const latest = recent[recent.length - 1];
            // Short on screen; screen readers get the latest signal in words instead of a triangle.
            slot.tag.replaceChildren(
                el(
                    "span",
                    { "aria-hidden": "true" },
                    SIGNAL_CODES[latest.kind],
                    el("span", { class: `mark-${latest.dir}` }, latest.dir === "up" ? "▲" : "▼")
                ),
                el("span", { class: "visually-hidden" }, `Signal: ${signalLabel(latest)}`)
            );
            slot.tag.title = recent.map((s) => `${when(pts[s.i].t)}: ${signalLabel(s)}`).join("\n");
            slot.tag.hidden = false;
        });
    }

    async function fill(): Promise<void> {
        try {
            const quotes = await getQuotes(
                db,
                slots.map((s) => s.item)
            );
            slots.forEach((slot, i) => {
                const priced = quotes[i];
                if (!priced) {
                    slot.last.textContent = "—";
                    slot.move.replaceChildren("No data");
                    return;
                }
                const { quote, series } = priced;
                const dir = direction(quote.previousClose, quote.price);
                // A tick since the last fill flashes the price, green or red (not under reduced motion; see CSS).
                if (slot.price != null && quote.price != null && quote.price !== slot.price) {
                    slot.last.classList.remove("tick-up", "tick-down");
                    void slot.last.offsetWidth; // restarts the animation
                    slot.last.classList.add(quote.price > slot.price ? "tick-up" : "tick-down");
                }
                slot.price = quote.price;
                slot.change =
                    quote.price != null && quote.previousClose
                        ? (quote.price - quote.previousClose) / quote.previousClose
                        : null;
                slot.spark.replaceChildren(sparkline(series, quote.previousClose, dir));
                slot.last.textContent = price(quote.price, quote.currency, slot.item.kind);
                slot.move.className = `move ${dir}`;
                slot.move.replaceChildren(slot.change == null ? "—" : percent(slot.change), moveBadge(dir));
            });
            if (order !== "list") arrange();
            if (!tagged) void tag();
        } catch (error) {
            on.error(`Prices aren't available: ${errorText(error)}`);
            for (const slot of slots) if (slot.last.textContent === "…") slot.last.textContent = "—";
        }
    }

    return {
        element: el("div", {}, sorter.group, ul),
        fill,
        select: (id) => slots.forEach((s) => s.pick.toggleAttribute("aria-current", s.item.id === id)),
    };
}
