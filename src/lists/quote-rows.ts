// A watchlist's instruments as quote rows (symbol and name, today's sparkline, price and move, and a remove button,
// none for a curated list, which is read only) or as one of the other views in this folder, under a bar that switches
// between them and sorts the rows by the day's move, and a line with the list's breadth and a CSV export.
// The rows render at once; fill() puts the prices in when they arrive, and again on each refresh. The first fill
// also fetches a year of daily bars: the rows' signal tags, relative strength against a benchmark index, period
// returns and the other views come from them. Later fills flash a price that moved.

import type { Client } from "../data/supabase";
import { getDetail, getQuotes, type Priced, type Range } from "../data/market";
import { atr, isIntraday, rebase } from "../analysis/indicators";
import { PERIOD_LABELS, periodReturn, QUARTER_BARS } from "../analysis/performance";
import { type Signal, SIGNAL_CODES, signalLabel, VOLUME_AVERAGE } from "../analysis/signals";
import type { InstrumentSummary, Watchlist } from "../data/watchlists";
import { type Point, points, seriesSignals } from "../charts/shared";
import { moveBadge, sparkline } from "../charts/sparkline";
import { button, el, errorText, toggles } from "../common/dom";
import { chartDate, direction, percent, price } from "../common/format";
import { LOCALE_CHANGED } from "../common/preferences";
import { breadth } from "./breadth";
import { calendarTable } from "./calendar";
import { correlationMatrix } from "./correlation";
import { downloadCsv } from "./csv";
import { heatmap } from "./heatmap";
import { returnsTable } from "./returns";
import type { RowStat } from "./shared";

// Daily bars over a year: enough for SMA 200 (breadth), returns back to 1Y, and every signal's warm-up.
export const DAILY_RANGE: Range = "1y";

export const RECENT_BARS = 5; // a week of sessions: the tags' and the screener's window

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

type Slot = {
    pick: HTMLElement;
    spark: HTMLElement;
    last: HTMLElement;
    move: HTMLElement;
    tag: HTMLElement;
    rs: HTMLElement;
    stat: RowStat;
    retitle?: () => void; // the signal tag's tooltip, in the current date format
};

// Relative strength: the move over QUARTER_BARS against the benchmark's over the same days, as a fraction (0.05 is
// 5% ahead of it). The rows and the screener's leaders screen use it.
export function strength(pts: Point[], bench: Point[]): number | null {
    const run = pts.slice(-QUARTER_BARS - 1);
    const { line } = rebase(
        run.map((p) => p.t),
        run.map((p) => p.c),
        bench.map((p) => p.t),
        bench.map((p) => p.c)
    );
    const b = line[line.length - 1];
    return run.length > 1 && b ? run[run.length - 1].c / b - 1 : null;
}

// The daily bars and the signals in their last RECENT_BARS; none for intraday bars (from a function deployed before
// ranges were accepted), which aren't what the tags and the screener describe.
export function recentSignals(d: Priced | null): { pts: Point[]; recent: Signal[] } {
    const pts = d ? points(d.series) : [];
    if (pts.length < 2 || isIntraday(pts.map((p) => p.t))) return { pts: [], recent: [] };
    const all = d ? seriesSignals(d.series, pts) : [];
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
    const bench = on.benchmark ?? null;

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
        const stat: RowStat = {
            item,
            price: null,
            currency: null,
            change: null,
            returns: {},
            rs: null,
            fromHigh: null,
            relVol: null,
            atrPct: null,
            daily: [],
            signal: null,
        };
        return { pick, spark, last, move, tag, rs, stat };
    });

    const rows = slots.map((slot) => {
        const remove = on.remove;
        if (!remove) return el("li", { class: "quote-row" }, slot.pick);
        const drop = button("×", () => remove(slot.stat.item), "quiet drop", {
            "aria-label": `Remove ${slot.stat.item.symbol} from ${list.name}`,
            title: "Remove",
        });
        return el("li", { class: "quote-row" }, slot.pick, drop);
    });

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
            const times = pts.map((p) => p.t);
            const closes = pts.map((p) => p.c);
            for (const [p] of PERIOD_LABELS) s.returns[p] = pts.length ? periodReturn(times, closes, p) : null;
            const q = d?.quote;
            s.fromHigh = q?.price != null && q.fiftyTwoWeekHigh ? q.price / q.fiftyTwoWeekHigh - 1 : null;
            const before = pts.slice(-VOLUME_AVERAGE - 1, -1);
            const avgVol = before.reduce((a, p) => a + p.v, 0) / (before.length || 1);
            s.relVol = before.length === VOLUME_AVERAGE && avgVol > 0 ? pts[pts.length - 1].v / avgVol : null;
            const range = d?.series.h
                ? atr(
                      pts.map((p) => p.h),
                      pts.map((p) => p.l),
                      closes
                  ).at(-1)
                : null;
            s.atrPct = range != null && closes.length ? range / closes[closes.length - 1] : null;
            s.rs =
                bench && benchPts.length > 1 && s.item.id !== bench.id && pts.length > 1
                    ? strength(pts, benchPts)
                    : null;
            if (bench && s.rs != null) {
                slot.rs.className = `rs ${direction(1, 1 + s.rs)}`;
                slot.rs.textContent = `3M ${percent(s.rs)} vs ${bench.symbol}`;
                slot.rs.title = `Relative strength: ${s.item.symbol}'s move over three months against ${bench.symbol}'s`;
                slot.rs.hidden = false;
            }
            if (!d || !recent.length) return;
            const latest = recent[recent.length - 1];
            s.signal = signalLabel(latest);
            // Short on screen; screen readers get the latest signal in words instead of a triangle.
            slot.tag.replaceChildren(
                el(
                    "span",
                    { "aria-hidden": "true" },
                    SIGNAL_CODES[latest.kind],
                    el("span", { class: `mark-${latest.dir}` }, latest.dir === "up" ? "▲" : "▼")
                ),
                el("span", { class: "visually-hidden" }, `Signal: ${s.signal}`)
            );
            slot.retitle = () => {
                const when = chartDate(d.quote.timezone ?? undefined, false);
                slot.tag.title = recent.map((r) => `${when(pts[r.i].t)}: ${signalLabel(r)}`).join("\n");
            };
            slot.retitle();
            slot.tag.hidden = false;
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
            slots.forEach((slot, i) => {
                const priced = quotes[i];
                const s = slot.stat;
                if (!priced) {
                    slot.last.textContent = "—";
                    slot.move.replaceChildren("No data");
                    return;
                }
                const { quote, series } = priced;
                const dir = direction(quote.previousClose, quote.price);
                // A tick since the last fill flashes the price, green or red (not under reduced motion; see CSS).
                if (s.price != null && quote.price != null && quote.price !== s.price) {
                    slot.last.classList.remove("tick-up", "tick-down");
                    void slot.last.offsetWidth; // restarts the animation
                    slot.last.classList.add(quote.price > s.price ? "tick-up" : "tick-down");
                }
                s.price = quote.price;
                s.currency = quote.currency;
                s.change =
                    quote.price != null && quote.previousClose
                        ? (quote.price - quote.previousClose) / quote.previousClose
                        : null;
                slot.spark.replaceChildren(sparkline(series, quote.previousClose, dir));
                slot.last.textContent = price(quote.price, quote.currency, s.item.kind);
                slot.move.className = `move ${dir}`;
                slot.move.replaceChildren(s.change == null ? "—" : percent(s.change), moveBadge(dir));
            });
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
