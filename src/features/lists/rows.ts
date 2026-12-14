// One quote row: the button that opens the instrument (symbol, a signal tag, name, today's sparkline, price, move and
// relative strength), with a remove button on the user's own lists; and what fills it in as prices and daily bars
// arrive. quote-rows.ts lays the rows out and fetches for them.

import type { Priced } from "../../data/market";
import type { InstrumentSummary } from "../../data/watchlists";
import type { Point } from "../../analysis/bars";
import { type Signal, SIGNAL_CODES, signalLabel } from "../../analysis/signals";
import { moveBadge, sparkline } from "../../charts/sparkline";
import { button, el } from "../../components/dom";
import { chartDate, direction, percent, price } from "../../lib/format";
import type { RowStat } from "./shared";

export type Slot = {
    row: HTMLLIElement;
    pick: HTMLElement;
    spark: HTMLElement;
    last: HTMLElement;
    move: HTMLElement;
    tag: HTMLElement;
    rs: HTMLElement;
    stat: RowStat;
    retitle?: () => void; // the signal tag's tooltip, in the current date format
};

// `remove` is left out for a read-only list; `listName` labels its button.
export function quoteSlot(
    item: InstrumentSummary,
    listName: string,
    open: (item: InstrumentSummary) => void,
    remove?: (item: InstrumentSummary) => void
): Slot {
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
    pick.addEventListener("click", () => open(item));
    const drop = remove
        ? [
              button("×", () => remove(item), "quiet drop", {
                  "aria-label": `Remove ${item.symbol} from ${listName}`,
                  title: "Remove",
              }),
          ]
        : [];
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
    return { row: el("li", { class: "quote-row" }, pick, ...drop), pick, spark, last, move, tag, rs, stat };
}

// Today's price, move and sparkline, or "No data"; a tick since the last fill flashes the price, green or red (not
// under reduced motion; see CSS).
export function showPrice(slot: Slot, priced: Priced | null): void {
    const s = slot.stat;
    if (!priced) {
        slot.last.textContent = "—";
        slot.move.replaceChildren("No data");
        return;
    }
    const { quote, series } = priced;
    const dir = direction(quote.previousClose, quote.price);
    if (s.price != null && quote.price != null && quote.price !== s.price) {
        slot.last.classList.remove("tick-up", "tick-down");
        void slot.last.offsetWidth; // restarts the animation
        slot.last.classList.add(quote.price > s.price ? "tick-up" : "tick-down");
    }
    s.price = quote.price;
    s.currency = quote.currency;
    s.change =
        quote.price != null && quote.previousClose ? (quote.price - quote.previousClose) / quote.previousClose : null;
    slot.spark.replaceChildren(sparkline(series, quote.previousClose, dir));
    slot.last.textContent = price(quote.price, quote.currency, s.item.kind);
    slot.move.className = `move ${dir}`;
    slot.move.replaceChildren(s.change == null ? "—" : percent(s.change), moveBadge(dir));
}

// The row's relative strength against `bench`, once its daily stats are in.
export function showStrength(slot: Slot, bench: InstrumentSummary): void {
    const s = slot.stat;
    if (s.rs == null) return;
    slot.rs.className = `rs ${direction(1, 1 + s.rs)}`;
    slot.rs.textContent = `3M ${percent(s.rs)} vs ${bench.symbol}`;
    slot.rs.title = `Relative strength: ${s.item.symbol}'s move over three months against ${bench.symbol}'s`;
    slot.rs.hidden = false;
}

// The tag for the latest of `recent` (signals on `pts`), with every one dated in its tooltip; short on screen, the
// latest in words for screen readers instead of a triangle.
export function showSignals(slot: Slot, recent: Signal[], pts: Point[], timeZone: string | null): void {
    const latest = recent[recent.length - 1];
    if (!latest) return;
    slot.stat.signal = signalLabel(latest);
    slot.tag.replaceChildren(
        el(
            "span",
            { "aria-hidden": "true" },
            SIGNAL_CODES[latest.kind],
            el("span", { class: `mark-${latest.dir}` }, latest.dir === "up" ? "▲" : "▼")
        ),
        el("span", { class: "visually-hidden" }, `Signal: ${slot.stat.signal}`)
    );
    slot.retitle = () => {
        const when = chartDate(timeZone ?? undefined, false);
        slot.tag.title = recent.map((r) => `${when(pts[r.i].t)}: ${signalLabel(r)}`).join("\n");
    };
    slot.retitle();
    slot.tag.hidden = false;
}
