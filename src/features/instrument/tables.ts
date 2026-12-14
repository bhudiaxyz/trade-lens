// The instrument panel's tables, each built from market data alone: where the price sits in its day's and 52-week
// ranges, the key stats grid, the price history, what followed each kind of signal on the chart, a technical summary
// from the daily bars, and the average move by calendar month.

import { type Backtest, TRADE_COST } from "../../analysis/backtest";
import { isIntraday } from "../../analysis/indicators";
import type { Month, Record } from "../../analysis/performance";
import { signalType } from "../../analysis/signals";
import { clamp } from "../../lib/math";
import type { DetailResponse } from "../../data/market";
import { el, fold } from "../../components/dom";
import { SUMMARY_TITLE } from "../../config/chart-options";
import { change, chartDate, compact, date, direction, MONTHS, percent, ratio } from "../../lib/format";
import type { SummaryGroup, SummaryRow } from "../../analysis/summary";

const SEASON_FULL = 0.05; // a month's average move that tints its cell fully
const SEASON_TINT = 60; // that tint, in percent of the direction's colour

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

// Label and value pairs, grouped as finance sites lay them out (the day, then dividends and valuation, then the
// company), flowing down as many columns as fit (.facts); `risk` (from daily bars) is a line of its own after them.
// Rows the source doesn't have are left out.
export function statsGrid(d: DetailResponse, money: Money, risk: [string, string][] = []): HTMLElement[] {
    const q = d.quote;
    const s = d.stats;
    const m = (v: number | null | undefined) => (v == null ? null : money(v));
    const n = (v: number | null | undefined) => (v == null ? null : compact(v));
    const groups: [string, string | null][][] = [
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
            ["Beta", s?.beta != null ? ratio(s.beta) : null],
            ["Shares outstanding", n(s?.sharesOutstanding)],
            ["No. of employees", n(s?.employees)],
            ["Next earnings", s?.earningsDate != null ? date(s.earningsDate) : null],
        ],
    ];
    const list = (cls: string, rows: [string, string | null][]) => {
        const cells = rows
            .filter((r): r is [string, string] => r[1] != null)
            .map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v)));
        return cells.length ? [el("dl", { class: cls }, ...cells)] : [];
    };
    return [...list("facts", groups.flat()), ...list("risk", risk)];
}

// Each bar of the range, newest first: when, close, change on the bar before, volume. Scrolls inside its box.
export function historyTable(d: DetailResponse, money: Money): HTMLElement {
    const tz = d.quote.timezone;
    const intraday = isIntraday(d.series.t);
    const when = intraday ? chartDate(undefined, true) : (t: number) => date(t, tz ?? undefined);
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
    const head = [intraday ? "Time (UTC)" : "Date", "Close", "Change", "Change %", "Volume"].map((h) =>
        el("th", { scope: "col" }, h)
    );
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

// Each kind of signal traded long from an up signal to the next down one, against holding through the chart's bars.
export function backtestTable(results: Backtest[], hold: number): HTMLElement {
    if (!results.length) return el("p", { class: "hint" }, "No up signals on this chart to trade yet.");
    const head = ["Signal", "Trades", "Won", "Average trade", "Total return", "Largest drop", "Time in market"].map(
        (h) => el("th", { scope: "col" }, h)
    );
    const move = (v: number) => el("td", { class: `dir ${direction(1, 1 + v)}` }, percent(v));
    const rows = results.map((r) =>
        el(
            "tr",
            {},
            el("th", { scope: "row" }, signalType(r.kind, "up")),
            el("td", {}, String(r.trades)),
            el("td", {}, `${Math.round(r.hit * 100)}%`),
            move(r.average),
            move(r.total),
            move(r.drawdown),
            el("td", {}, `${Math.round(r.exposure * 100)}%`)
        )
    );
    return el(
        "div",
        { class: "track-record" },
        el("table", {}, el("thead", {}, el("tr", {}, ...head)), el("tbody", {}, ...rows)),
        el(
            "p",
            { class: "hint" },
            `Buying at the open after an up signal and selling at the open after the next down one, ${TRADE_COST * 100}% each way. Holding through the same bars: ${percent(hold)}. Past bars only; it isn't a forecast or advice.`
        )
    );
}

// The technical summary: its groups of rows (analysis/summary.ts), each folding, under a title that folds them all;
// each is open while its title is in `open`, which folding updates.
export function summaryCard(groups: [SummaryGroup, SummaryRow[]][], open: Set<string>): HTMLElement {
    return fold(
        SUMMARY_TITLE,
        open,
        el(
            "div",
            { class: "summary" },
            ...groups.map(([title, rows]) =>
                fold(
                    title,
                    open,
                    el(
                        "dl",
                        {},
                        ...rows.map(([k, v, dir]) =>
                            el("div", {}, el("dt", {}, k), el("dd", dir ? { class: `dir ${dir}` } : {}, v))
                        )
                    )
                )
            ),
            el("p", { class: "hint" }, "From daily bars. It describes where the price stands, not where it's going.")
        )
    );
}

// Each calendar month's average move over the instrument's history, tinted by direction and size, with how many of
// its years it ended higher.
export function seasonTable(months: Month[]): HTMLElement {
    const years = Math.max(...months.map((m) => m.n));
    if (years < 2) return el("p", { class: "hint" }, "Seasonality needs at least two years of monthly prices.");
    const cells = months.map((m) => {
        const td = el(
            "td",
            {
                class: m.n ? `dir ${direction(1, 1 + m.mean)}` : "",
                title: m.n ? `Higher in ${Math.round(m.higher * m.n)} of ${m.n} years` : "",
            },
            m.n ? percent(m.mean) : "—"
        );
        td.style.setProperty("--heat", `${Math.min(1, Math.abs(m.mean) / SEASON_FULL) * SEASON_TINT}%`);
        return td;
    });
    const higher = months.map((m) => el("td", {}, m.n ? `${Math.round(m.higher * 100)}%` : "—"));
    return el(
        "div",
        { class: "season" },
        el(
            "div",
            { class: "returns-scroll", tabindex: "0", role: "region", "aria-label": "Seasonality" },
            el(
                "table",
                {},
                el("thead", {}, el("tr", {}, el("td"), ...MONTHS.map((name) => el("th", { scope: "col" }, name)))),
                el(
                    "tbody",
                    {},
                    el("tr", {}, el("th", { scope: "row" }, "Average move"), ...cells),
                    el("tr", {}, el("th", { scope: "row" }, "Ended higher"), ...higher)
                )
            )
        ),
        el("p", { class: "hint" }, `Over ${years} years of monthly closes. Past seasons don't promise future ones.`)
    );
}
