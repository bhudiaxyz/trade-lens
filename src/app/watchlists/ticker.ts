// A strip of index quotes across the top of the signed-in view: each index's price and day's move, and whether its
// market is open, with ‹ and › buttons that page it sideways when it's wider than the screen (its scrollbar is
// hidden). The watchlist view fills it with the catalogue's indices, and again on each refresh.

import { getQuotes } from "../../data/market";
import type { Client } from "../../data/supabase";
import type { InstrumentSummary } from "../../data/watchlists";
import { button, el } from "../../components/dom";
import { direction, percent, price } from "../../lib/format";

const TICKER_MAX = 12; // indices in the strip

const PAGE = 0.8; // a chevron scrolls this share of the strip's width, so one index stays in view across a page

export function indexTicker(db: Client): {
    element: HTMLElement;
    fill: (indices: InstrumentSummary[]) => Promise<void>;
} {
    const list = el("ul", { class: "ticker", "aria-label": "Indices" });
    const page = (dir: 1 | -1) => {
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        list.scrollBy({ left: dir * list.clientWidth * PAGE, behavior: still ? "auto" : "smooth" });
    };
    const back = button("‹", () => page(-1), "quiet scroll left", { "aria-label": "Scroll the indices left" });
    const on = button("›", () => page(1), "quiet scroll right", { "aria-label": "Scroll the indices right" });
    // Each chevron shows only while there's more that way; the observer goes with the strip when it's removed.
    const sync = () => {
        back.hidden = list.scrollLeft <= 1;
        on.hidden = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
    };
    list.addEventListener("scroll", sync, { passive: true });
    new ResizeObserver(sync).observe(list);
    const element = el("div", { class: "ticker-bar" }, back, list, on);
    // Each index's price and day's move, with whether its market is open. Optional: on failure the strip stays as it
    // was.
    async function fill(indices: InstrumentSummary[]): Promise<void> {
        const shown = indices.slice(0, TICKER_MAX);
        const quotes = await getQuotes(db, shown).catch(() => null);
        if (!quotes) return;
        list.replaceChildren(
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
        sync();
    }
    return { element, fill };
}
