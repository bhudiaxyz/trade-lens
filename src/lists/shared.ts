// What a watchlist's views share: the row data they're built from (RowStat, filled by quote-rows.ts), the moves'
// columns, and the instrument link each view's rows open the panel with.

import { type Period, PERIOD_LABELS } from "../analysis/performance";
import type { Stats } from "../data/market";
import type { InstrumentSummary } from "../data/watchlists";
import type { Point } from "../charts/shared";
import { el } from "../common/dom";

export const HEAT_RANGE = 62; // a tile's or cell's tint, in percent of its colour, added for the strongest value

export type Column = "1d" | Period;

// The returns table's columns: the moves, then where the price sits and how it's trading.
export type Key = Column | "high" | "relvol" | "rs" | "atr";

// What the views know about one instrument: today's price and move from the quote, the rest from its daily bars.
export type RowStat = {
    item: InstrumentSummary;
    price: number | null;
    currency: string | null;
    change: number | null; // today's move, as a fraction
    returns: Partial<Record<Period, number | null>>;
    rs: number | null; // relative strength over three months (quote-rows.ts)
    fromHigh: number | null; // the price against its 52-week high, as a fraction (-0.1 is 10% under it)
    relVol: number | null; // the latest bar's volume against its 20-bar average (2 is twice)
    atrPct: number | null; // the average true range as a share of the price
    daily: Point[];
    signal: string | null; // the latest recent signal, in words
    events?: Stats | null; // for the calendar: undefined until fetched, null if the source had none
};

export const COLUMNS: readonly [Column, string][] = [["1d", "1D"], ...PERIOD_LABELS];

export const value = (s: RowStat, col: Key): number | null => {
    if (col === "1d") return s.change;
    if (col === "high") return s.fromHigh;
    if (col === "relvol") return s.relVol;
    if (col === "rs") return s.rs;
    if (col === "atr") return s.atrPct;
    return s.returns[col] ?? null;
};

// The symbol as a button that opens the instrument (data-id: the rows' selection and j/k keys find it).
export const openButton = (
    item: InstrumentSummary,
    open: (item: InstrumentSummary) => void,
    cls: string,
    ...kids: (Node | string)[]
) => {
    const b = el("button", { type: "button", class: cls, "data-id": String(item.id) }, ...kids);
    b.addEventListener("click", () => open(item));
    return b;
};

// A table row's heading: the symbol and name, as a link that opens the instrument.
export const instrumentHeading = (item: InstrumentSummary, open: (item: InstrumentSummary) => void) =>
    el(
        "th",
        { scope: "row" },
        openButton(
            item,
            open,
            "link",
            el("span", { class: "symbol" }, item.symbol),
            el("span", { class: "name" }, item.name)
        )
    );
