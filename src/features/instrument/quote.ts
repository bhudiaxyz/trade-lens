// The panel's quote line: the price and today's move, then when (the exchange's clock, with the user's time zone in
// brackets) and the currency.

import type { Quote } from "../../data/market";
import type { InstrumentSummary } from "../../data/watchlists";
import { moveBadge } from "../../charts/sparkline";
import { el } from "../../components/dom";
import { change, currencyLabel, direction, marketTime, percent, price } from "../../lib/format";

// Today's move as a fraction, or null without a price and a previous close.
export function todaysMove(q: Quote): number | null {
    return q.price != null && q.previousClose ? (q.price - q.previousClose) / q.previousClose : null;
}

export function quoteLine(q: Quote, kind: InstrumentSummary["kind"], timeZone: string): HTMLElement[] {
    const dir = direction(q.previousClose, q.price);
    const move = todaysMove(q);
    const moved =
        move != null && q.price != null && q.previousClose
            ? el(
                  "span",
                  { class: `move ${dir}` },
                  moveBadge(dir),
                  `${percent(move)} (${change(q.price - q.previousClose)}) Today`
              )
            : el("span", { class: "move flat" }, "—");
    const when = q.marketTime
        ? `${q.marketOpen ? "As of" : "Closed:"} ${marketTime(q.marketTime, q.timezone, timeZone)}`
        : "";
    return [
        el("div", { class: "quote-line" }, el("span", { class: "last" }, price(q.price, q.currency, kind)), moved),
        el("p", { class: "as-of" }, [when, currencyLabel(q.currency, kind)].filter(Boolean).join(" · ")),
    ];
}
