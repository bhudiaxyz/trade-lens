// The Calendar view: each instrument's next earnings and ex-dividend dates (fetched by quote-rows.ts when it opens).

import type { InstrumentSummary } from "../../data/watchlists";
import { el } from "../../components/dom";
import { date, percent } from "../../lib/format";
import { instrumentHeading, type RowStat } from "./shared";

// Each instrument's next earnings date and ex-dividend date, soonest earnings first; `ready` once they're fetched.
export function calendarTable(stats: RowStat[], open: (item: InstrumentSummary) => void, ready: boolean): HTMLElement {
    if (!ready) return el("p", { class: "hint" }, "Loading earnings and dividend dates…");
    const soon = (s: RowStat) => s.events?.earningsDate ?? Infinity;
    const rows = [...stats]
        .sort((a, b) => soon(a) - soon(b))
        .map((s) =>
            el(
                "tr",
                {},
                instrumentHeading(s.item, open),
                el("td", {}, date(s.events?.earningsDate)),
                el("td", {}, date(s.events?.exDividendDate)),
                el("td", {}, s.events?.dividendYield != null ? percent(s.events.dividendYield).replace("+", "") : "—")
            )
        );
    const head = ["Instrument", "Next earnings", "Ex-dividend", "Dividend yield"].map((h) =>
        el("th", { scope: "col" }, h)
    );
    return el(
        "div",
        { class: "returns-scroll", tabindex: "0", role: "region", "aria-label": "Calendar" },
        el("table", { class: "returns" }, el("thead", {}, el("tr", {}, ...head)), el("tbody", {}, ...rows)),
        el("p", { class: "hint" }, "From the market source; an ex-dividend date may be the latest one, already past.")
    );
}
