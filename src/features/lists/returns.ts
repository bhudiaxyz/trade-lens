// The Returns view: each instrument's moves and trading measures as a table sorted by any column.

import type { InstrumentSummary } from "../../data/watchlists";
import { button, el } from "../../components/dom";
import { direction, percent } from "../../lib/format";
import { COLUMNS, instrumentHeading, type Key, type RowStat, value } from "./shared";

const KEYS: readonly [Key, string][] = [
    ...COLUMNS,
    ["high", "From 52W high"],
    ["relvol", "Rel. vol."],
    ["rs", "RS 3M"],
    ["atr", "ATR %"],
];

let sortBy: { col: Key; desc: boolean } = { col: "1d", desc: true }; // for the session, across lists

// Moves are coloured by direction; relative volume and ATR are sizes, so they aren't.
const cell = (v: number | null, col: Key) => {
    if (v == null) return el("td", {}, "—");
    if (col === "relvol") return el("td", {}, `${v.toFixed(1)}×`);
    if (col === "atr") return el("td", {}, percent(v).replace(/^\+/, ""));
    return el("td", { class: `dir ${direction(1, 1 + v)}` }, percent(v));
};

// Each instrument's move over each period, how far it is from its 52-week high, its relative volume, strength and
// ATR; sorted by a column (click its heading; again to reverse).
export function returnsTable(stats: RowStat[], open: (item: InstrumentSummary) => void, ready: boolean): HTMLElement {
    const wrap = el("div", { class: "returns-scroll", tabindex: "0", role: "region", "aria-label": "Returns" });
    const draw = (focus?: Key) => {
        const { col, desc } = sortBy;
        const rank = (s: RowStat) => value(s, col) ?? (desc ? -Infinity : Infinity);
        const sorted = [...stats].sort((a, b) => (desc ? rank(b) - rank(a) : rank(a) - rank(b)));
        const heads = KEYS.map(([c, label]) => {
            const b = button(label, () => {
                sortBy = { col: c, desc: c === col ? !desc : true };
                draw(c);
            });
            b.dataset.col = c;
            const th = el("th", { scope: "col" }, b);
            if (c === col) th.setAttribute("aria-sort", desc ? "descending" : "ascending");
            return th;
        });
        const rows = sorted.map((s) =>
            el(
                "tr",
                {},
                instrumentHeading(s.item, open),
                ...KEYS.map(([c]) => cell(c === "1d" || ready ? value(s, c) : null, c))
            )
        );
        wrap.replaceChildren(
            el(
                "table",
                { class: "returns" },
                el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Instrument"), ...heads)),
                el("tbody", {}, ...rows)
            )
        );
        if (focus) wrap.querySelector<HTMLButtonElement>(`[data-col="${focus}"]`)?.focus();
    };
    draw();
    return wrap;
}
