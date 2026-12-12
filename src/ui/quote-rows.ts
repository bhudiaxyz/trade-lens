// A watchlist's instruments as quote rows: symbol and name, today's sparkline, price and move, and a remove button
// (none for a curated list, which is read only), under a bar that sorts them by the day's move.
// The rows render at once; fill() puts the prices in when they arrive, and again on each refresh. The first fill
// also tags rows with signals from the last few daily bars; later fills flash a price that moved.

import type { Client } from "../data/supabase";
import { getQuotes, type Range } from "../data/market";
import { isIntraday } from "../analysis/indicators";
import { SIGNAL_CODES, signalLabel, signals } from "../analysis/signals";
import type { InstrumentSummary, Watchlist } from "../data/watchlists";
import { points } from "./charts/shared";
import { moveBadge, sparkline } from "./charts/sparkline";
import { el, errorText, toggles } from "./dom";
import { chartDate, direction, percent, price } from "./format";

const SIGNAL_RANGE: Range = "6mo"; // daily bars, enough for SMA 50 and MACD to warm up
const RECENT_BARS = 5; // a week of sessions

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
    item: InstrumentSummary;
    price: number | null; // the last fill's
    change: number | null; // the day's move, as a fraction
};

export function quoteRows(
    db: Client,
    list: Watchlist,
    on: {
        open: (item: InstrumentSummary) => void;
        remove?: (item: InstrumentSummary) => void; // left out for a read-only list
        error: (message: string) => void;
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
            el("span", { class: "px" }, last, move)
        );
        pick.addEventListener("click", () => on.open(item));
        return { pick, spark, last, move, tag, item, price: null, change: null };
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

    // Once per list: daily signals change once a day, so the minute refresh doesn't repeat this. Optional, so a
    // failure leaves the rows untagged. A function deployed before ranges were accepted answers with intraday bars,
    // which aren't what the tags describe, so those are skipped.
    let tagged = false;
    async function tag(): Promise<void> {
        tagged = true;
        const daily = await getQuotes(
            db,
            slots.map((s) => s.item),
            SIGNAL_RANGE
        ).catch(() => []);
        slots.forEach((slot, n) => {
            const d = daily[n];
            const pts = d ? points(d.series) : [];
            if (!d || pts.length < 2 || isIntraday(pts.map((p) => p.t))) return;
            const recent = signals(
                pts.map((p) => p.c),
                pts.map((p) => p.v)
            ).filter((s) => s.i >= pts.length - RECENT_BARS);
            if (!recent.length) return;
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
