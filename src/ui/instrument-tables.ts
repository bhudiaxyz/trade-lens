// The instrument panel's tables, each built from market data alone: where the price sits in its day's and 52-week
// ranges, the key stats grid, the price history, and what followed each kind of signal on the chart.

import { isIntraday } from "../analysis/indicators";
import type { Record } from "../analysis/performance";
import { signalType } from "../analysis/signals";
import { clamp } from "../core/math";
import type { DetailResponse } from "../data/market";
import { el } from "./dom";
import { change, compact, date, direction, marketTime, percent } from "./format";

type Money = (v: number | null | undefined) => string;

// The low, a bar with a marker at the price, and the high; a range the source lacks is left out.
export function rangeBars(d: DetailResponse, money: Money): HTMLElement {
    const q = d.quote;
    const ranges: [string, number | null, number | null][] = [
        ["Day's range", q.dayLow, q.dayHigh],
        ["52-week range", q.fiftyTwoWeekLow, q.fiftyTwoWeekHigh],
    ];
    const bars = ranges.flatMap(([label, lo, hi]) => {
        if (lo == null || hi == null || q.price == null || hi <= lo) return [];
        const at = clamp((q.price - lo) / (hi - lo), 0, 1);
        return [
            el(
                "div",
                {
                    class: "range-bar",
                    role: "img",
                    "aria-label": `${label}: ${money(q.price)}, ${Math.round(at * 100)}% of the way from ${money(lo)} to ${money(hi)}`,
                },
                el("span", { class: "label", "aria-hidden": "true" }, label),
                el("span", { class: "lo", "aria-hidden": "true" }, money(lo)),
                el("span", { class: "track", style: `--at: ${at * 100}%` }),
                el("span", { class: "hi", "aria-hidden": "true" }, money(hi))
            ),
        ];
    });
    return el("div", { class: "range-bars" }, ...bars);
}

// Columns of label and value, as finance sites lay them out, with `risk` (from daily bars) as the last; rows the
// source doesn't have are left out.
export function statsGrid(d: DetailResponse, money: Money, risk: [string, string][] = []): HTMLElement[] {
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
            ["Next earnings", s?.earningsDate != null ? date(s.earningsDate) : null],
        ],
        risk,
    ];
    return columns
        .map((rows) => rows.filter((r): r is [string, string] => r[1] != null))
        .filter((rows) => rows.length)
        .map((rows) => el("dl", {}, ...rows.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v)))));
}

// Each bar of the range, newest first: when, close, change on the bar before, volume. Scrolls inside its box.
export function historyTable(d: DetailResponse, money: Money): HTMLElement {
    const tz = d.quote.timezone;
    const when = isIntraday(d.series.t) ? (t: number) => marketTime(t, tz) : (t: number) => date(t, tz ?? undefined);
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

// For each kind of signal on the chart, how the price had moved `ahead` bars later: how often it happened, the
// median move and how often it ended higher. Over this chart's bars only, so it's a record, not a forecast.
export function trackTable(records: Record[], ahead: number): HTMLElement {
    if (!records.length)
        return el("p", { class: "hint" }, `No signals on this chart with ${ahead} bars after them yet.`);
    const head = ["Signal", "Times", `Median move after ${ahead} bars`, "Ended higher"].map((h) =>
        el("th", { scope: "col" }, h)
    );
    const rows = records.map((r) =>
        el(
            "tr",
            {},
            el(
                "th",
                { scope: "row" },
                el("span", { class: `mark-${r.dir}`, "aria-hidden": "true" }, r.dir === "up" ? "▲ " : "▼ "),
                signalType(r.kind, r.dir)
            ),
            el("td", {}, String(r.n)),
            el("td", { class: `dir ${direction(1, 1 + r.median)}` }, percent(r.median)),
            el("td", {}, `${Math.round(r.higher * 100)}%`)
        )
    );
    return el(
        "div",
        { class: "track-record" },
        el("table", {}, el("thead", {}, el("tr", {}, ...head)), el("tbody", {}, ...rows)),
        el("p", { class: "hint" }, "What followed past signals on this chart's range. It isn't a forecast or advice.")
    );
}
