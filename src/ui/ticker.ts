// A strip of index quotes across the top of the signed-in view: each index's price and day's move, and whether its
// market is open. The watchlist view fills it with the catalogue's indices, and again on each refresh.

import { getQuotes } from "../data/market";
import type { Client } from "../data/supabase";
import type { InstrumentSummary } from "../data/watchlists";
import { el } from "./dom";
import { direction, percent, price } from "./format";

const TICKER_MAX = 12; // indices in the strip

export function indexTicker(db: Client): {
    element: HTMLUListElement;
    fill: (indices: InstrumentSummary[]) => Promise<void>;
} {
    const element = el("ul", { class: "ticker", "aria-label": "Indices" });
    // Each index's price and day's move, with whether its market is open. Optional: on failure the strip stays as it
    // was.
    async function fill(indices: InstrumentSummary[]): Promise<void> {
        const shown = indices.slice(0, TICKER_MAX);
        const quotes = await getQuotes(db, shown).catch(() => null);
        if (!quotes) return;
        element.replaceChildren(
            ...shown.flatMap((index, n) => {
                const q = quotes[n]?.quote;
                if (!q) return [];
                const dir = direction(q.previousClose, q.price);
                const move =
                    q.price != null && q.previousClose ? percent((q.price - q.previousClose) / q.previousClose) : "—";
                return [
                    el(
                        "li",
                        { title: index.name },
                        el("span", {
                            class: `market ${q.marketOpen ? "open" : "closed"}`,
                            title: q.marketOpen ? "Market open" : "Market closed",
                        }),
                        el("span", { class: "visually-hidden" }, q.marketOpen ? "Open:" : "Closed:"),
                        el("span", { class: "symbol" }, index.symbol),
                        el("span", { class: "last" }, price(q.price, q.currency, index.kind)),
                        el("span", { class: `move ${dir}` }, move)
                    ),
                ];
            })
        );
    }
    return { element, fill };
}
