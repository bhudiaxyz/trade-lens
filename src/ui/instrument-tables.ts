// The instrument panel's tables, each built from market data alone: the key stats grid and the price history.

import type { DetailResponse, Range } from "../data/market";
import { el } from "./dom";
import { change, compact, date, direction, marketTime, percent } from "./format";

type Money = (v: number | null | undefined) => string;

const INTRADAY: readonly Range[] = ["1d", "5d", "1mo"]; // ranges whose bars are shorter than a day

// Three columns of label and value, as finance sites lay them out; rows the source doesn't have are left out.
export function statsGrid(d: DetailResponse, money: Money): HTMLElement[] {
    const q = d.quote;
    const s = d.stats;
    const m = (v: number | null | undefined) => (v == null ? null : money(v));
    const n = (v: number | null | undefined) => (v == null ? null : compact(v));
    const columns: [string, string | null][][] = [
        [
            ["Open", m(q.open)],
            ["High", m(q.dayHigh)],
            ["Low", m(q.dayLow)],
            ["Mkt. cap", n(s?.marketCap)],
            ["Avg. vol.", n(s?.averageVolume)],
            ["Volume", n(q.volume)],
        ],
        [
            ["Dividend", s?.dividendYield != null ? percent(s.dividendYield).replace(/^\+/, "") : null],
            ["Quarterly dividend", m(s?.lastDividend)],
            ["Ex dividend date", s?.exDividendDate != null ? date(s.exDividendDate) : null],
            ["P/E ratio", s?.trailingPE != null ? s.trailingPE.toFixed(2) : null],
            ["52-wk high", m(q.fiftyTwoWeekHigh)],
            ["52-wk low", m(q.fiftyTwoWeekLow)],
        ],
        [
            ["EPS", m(s?.eps)],
            ["Beta", s?.beta != null ? s.beta.toFixed(2) : null],
            ["Shares outstanding", n(s?.sharesOutstanding)],
            ["No. of employees", n(s?.employees)],
        ],
    ];
    return columns
        .map((rows) => rows.filter((r): r is [string, string] => r[1] != null))
        .filter((rows) => rows.length)
        .map((rows) => el("dl", {}, ...rows.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v)))));
}

// Each bar of the range, newest first: when, close, change on the bar before, volume. Scrolls inside its box.
export function historyTable(d: DetailResponse, range: Range, money: Money): HTMLElement {
    const tz = d.quote.timezone;
    const when = INTRADAY.includes(range) ? (t: number) => marketTime(t, tz) : (t: number) => date(t, tz ?? undefined);
    const rows: HTMLTableRowElement[] = [];
    let prev: number | null = null;
    d.series.t.forEach((t, i) => {
        const c = d.series.c[i];
        if (c == null) return;
        const v = d.series.v[i];
        const dir = direction(prev, c);
        rows.push(
            el(
                "tr",
                {},
                el("th", { scope: "row" }, when(t)),
                el("td", {}, money(c)),
                el("td", { class: `dir ${dir}` }, prev == null ? "—" : change(c - prev)),
                el("td", { class: `dir ${dir}` }, !prev ? "—" : percent((c - prev) / prev)),
                el("td", {}, v ? compact(v) : "—")
            )
        );
        prev = c;
    });
    const head = ["Date", "Close", "Change", "Change %", "Volume"].map((h) => el("th", { scope: "col" }, h));
    return el(
        "div",
        { class: "history-scroll", tabindex: "0", role: "region", "aria-label": "Price history" },
        el("table", {}, el("thead", {}, el("tr", {}, ...head)), el("tbody", {}, ...rows.reverse()))
    );
}
