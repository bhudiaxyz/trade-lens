// A watchlist's instruments as quote rows: symbol and name, today's sparkline, price and move, and a remove button.
// The rows render at once; fill() puts the prices in when they arrive, and again on each refresh.

import type { Client } from "../data/supabase";
import { getQuotes } from "../data/market";
import type { InstrumentSummary, Watchlist } from "../data/watchlists";
import { moveBadge, sparkline } from "./charts/sparkline";
import { el, errorText } from "./dom";
import { direction, percent, price } from "./format";

export interface QuoteRows {
    element: HTMLElement;
    fill(): Promise<void>;
    select(id: number | null): void; // marks the row whose instrument is open
}

type Slot = { pick: HTMLElement; spark: HTMLElement; last: HTMLElement; move: HTMLElement; item: InstrumentSummary };

export function quoteRows(
    db: Client,
    list: Watchlist,
    on: {
        open: (item: InstrumentSummary) => void;
        remove: (item: InstrumentSummary) => void;
        error: (message: string) => void;
    }
): QuoteRows {
    if (!list.items.length) {
        return {
            element: el("p", { class: "empty" }, `${list.name} is empty. Search above to add instruments.`),
            fill: async () => {},
            select: () => {},
        };
    }

    const slots: Slot[] = list.items.map((item) => {
        const spark = el("span", { class: "spark-slot" });
        const last = el("span", { class: "last" }, "…");
        const move = el("span", { class: "move flat" });
        const pick = el(
            "button",
            { type: "button", class: "pick", "data-id": String(item.id) },
            el(
                "span",
                { class: "id" },
                el("span", { class: "symbol" }, item.symbol),
                el("span", { class: "name" }, item.name)
            ),
            spark,
            el("span", { class: "px" }, last, move)
        );
        pick.addEventListener("click", () => on.open(item));
        return { pick, spark, last, move, item };
    });

    const rows = slots.map((slot) => {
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
        drop.addEventListener("click", () => on.remove(slot.item));
        return el("li", { class: "quote-row" }, slot.pick, drop);
    });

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
                slot.spark.replaceChildren(sparkline(series, quote.previousClose, dir));
                slot.last.textContent = price(quote.price, quote.currency, slot.item.kind);
                slot.move.className = `move ${dir}`;
                slot.move.replaceChildren(
                    quote.price != null && quote.previousClose
                        ? percent((quote.price - quote.previousClose) / quote.previousClose)
                        : "—",
                    moveBadge(dir)
                );
            });
        } catch (error) {
            on.error(`Prices aren't available: ${errorText(error)}`);
            for (const slot of slots) if (slot.last.textContent === "…") slot.last.textContent = "—";
        }
    }

    return {
        element: el("ul", { class: "quote-rows", "aria-label": `Instruments in ${list.name}` }, ...rows),
        fill,
        select: (id) => slots.forEach((s) => s.pick.toggleAttribute("aria-current", s.item.id === id)),
    };
}
