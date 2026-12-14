// A watchlist's other views beside its quote rows (quote-rows.ts), all from the rows' data: period returns as a
// sortable table, a heatmap of one period's moves, a correlation matrix of daily moves; and the list's breadth and
// a CSV of it all. Each view redraws itself when its own controls change.

import { PERIODS, sma } from "../analysis/indicators";
import { correlation, type Period, PERIOD_LABELS, QUARTER_BARS } from "../analysis/performance";
import { clamp } from "../core/math";
import type { Stats } from "../data/market";
import type { InstrumentSummary } from "../data/watchlists";
import type { Point } from "./charts/shared";
import { button, el, toggles } from "./common/dom";
import { date, direction, percent, ratio } from "./common/format";

const CORRELATION_MAX = 12; // instruments in the matrix: more don't fit a panel

const HEAT_MIN = 8; // a tile's tint, in percent of its colour, for the smallest move
const HEAT_RANGE = 62; // added for a move of HEAT_FULL or more

const CSV_FORMULA = /^[=+\-@\t\r]/; // spreadsheets run a cell starting with these as a formula

export type Column = "1d" | Period;

// The returns table's columns: the moves, then where the price sits and how it's trading.
type Key = Column | "high" | "relvol" | "rs" | "atr";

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

const KEYS: readonly [Key, string][] = [
    ...COLUMNS,
    ["high", "From 52W high"],
    ["relvol", "Rel. vol."],
    ["rs", "RS 3M"],
    ["atr", "ATR %"],
];

// The move a heatmap tile shows at full strength, per period: a day's moves are smaller than a year's.
const HEAT_FULL: Record<Column, number> = { "1d": 0.03, "1w": 0.06, "1m": 0.1, "3m": 0.2, ytd: 0.3, "1y": 0.4 };

let sortBy: { col: Key; desc: boolean } = { col: "1d", desc: true }; // for the session, across lists
let heatOn: Column = "1d";

const value = (s: RowStat, col: Key): number | null => {
    if (col === "1d") return s.change;
    if (col === "high") return s.fromHigh;
    if (col === "relvol") return s.relVol;
    if (col === "rs") return s.rs;
    if (col === "atr") return s.atrPct;
    return s.returns[col] ?? null;
};

// Moves are coloured by direction; relative volume and ATR are sizes, so they aren't.
const cell = (v: number | null, col: Key) => {
    if (v == null) return el("td", {}, "—");
    if (col === "relvol") return el("td", {}, `${v.toFixed(1)}×`);
    if (col === "atr") return el("td", {}, percent(v).replace(/^\+/, ""));
    return el("td", { class: `dir ${direction(1, 1 + v)}` }, percent(v));
};

// The symbol as a button that opens the instrument (data-id: the rows' selection and j/k keys find it).
const openButton = (
    item: InstrumentSummary,
    open: (item: InstrumentSummary) => void,
    cls: string,
    ...kids: (Node | string)[]
) => {
    const b = el("button", { type: "button", class: cls, "data-id": String(item.id) }, ...kids);
    b.addEventListener("click", () => open(item));
    return b;
};

const lastAbove = (pts: Point[], n: number): boolean | null => {
    const avg = sma(
        pts.map((p) => p.c),
        n
    ).at(-1);
    return avg == null ? null : pts[pts.length - 1].c > avg;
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
                el(
                    "th",
                    { scope: "row" },
                    openButton(
                        s.item,
                        open,
                        "link",
                        el("span", { class: "symbol" }, s.item.symbol),
                        el("span", { class: "name" }, s.item.name)
                    )
                ),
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
                el(
                    "th",
                    { scope: "row" },
                    openButton(
                        s.item,
                        open,
                        "link",
                        el("span", { class: "symbol" }, s.item.symbol),
                        el("span", { class: "name" }, s.item.name)
                    )
                ),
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

// A tile per instrument, tinted green or red by its move over the chosen period, the biggest gains first.
export function heatmap(stats: RowStat[], open: (item: InstrumentSummary) => void, ready: boolean): HTMLElement {
    const tiles = el("div", { class: "heatmap" });
    const draw = () => {
        const sorted = [...stats].sort((a, b) => (value(b, heatOn) ?? -Infinity) - (value(a, heatOn) ?? -Infinity));
        tiles.replaceChildren(
            ...sorted.map((s) => {
                const v = heatOn === "1d" || ready ? value(s, heatOn) : null;
                const strength = v == null ? 0 : clamp(Math.abs(v) / HEAT_FULL[heatOn], 0, 1);
                const tile = openButton(
                    s.item,
                    open,
                    `heat-tile ${direction(1, v == null ? 1 : 1 + v)}`,
                    el("span", { class: "symbol" }, s.item.symbol),
                    el("span", { class: "pct" }, v == null ? "—" : percent(v))
                );
                tile.style.setProperty("--heat", `${HEAT_MIN + strength * HEAT_RANGE}%`);
                tile.title = s.item.name;
                return tile;
            })
        );
    };
    const periods = toggles(
        "Heatmap period",
        COLUMNS,
        (c) => c === heatOn,
        (c) => {
            heatOn = c;
            draw();
        }
    );
    periods.group.classList.add("small");
    draw();
    return el("div", {}, periods.group, tiles);
}

// How closely each pair's daily moves have followed each other over three months: 1 together, 0 unrelated, -1
// opposite. The first CORRELATION_MAX instruments with daily prices.
export function correlationMatrix(stats: RowStat[], ready: boolean): HTMLElement {
    if (!ready) return el("p", { class: "empty" }, "Loading daily prices…");
    const used = stats.filter((s) => s.daily.length > 1).slice(0, CORRELATION_MAX);
    if (used.length < 2)
        return el("p", { class: "empty" }, "Correlation needs two or more instruments with daily prices.");
    const series = used.map((s) => ({ t: s.daily.map((p) => p.t), c: s.daily.map((p) => p.c) }));
    const head = used.map((s) => el("th", { scope: "col", title: s.item.name }, s.item.symbol));
    const rows = used.map((s, i) =>
        el(
            "tr",
            {},
            el("th", { scope: "row", title: s.item.name }, s.item.symbol),
            ...used.map((_, j) => {
                const r = i === j ? 1 : correlation(series[i], series[j], QUARTER_BARS);
                const td = el("td", { class: r == null ? "" : r >= 0 ? "pos" : "neg" }, r == null ? "—" : ratio(r));
                if (r != null) td.style.setProperty("--heat", `${Math.abs(r) * HEAT_RANGE}%`);
                return td;
            })
        )
    );
    return el(
        "div",
        {},
        el(
            "p",
            { class: "hint" },
            "Correlation of daily moves over three months: 1 move together, 0 unrelated, −1 opposite." +
                (stats.length > used.length ? ` The first ${used.length} instruments with daily prices.` : "")
        ),
        el(
            "div",
            { class: "returns-scroll", tabindex: "0", role: "region", "aria-label": "Correlation matrix" },
            el(
                "table",
                { class: "correlation" },
                el("thead", {}, el("tr", {}, el("td"), ...head)),
                el("tbody", {}, ...rows)
            )
        )
    );
}

// "5 of 8 up today · 4 of 8 above their 50-day average · 3 of 7 above their 200-day": how broad the list's moves are.
export function breadth(stats: RowStat[]): string {
    const share = (flags: (boolean | null)[], what: string) => {
        const known = flags.filter((f) => f != null);
        return known.length ? `${known.filter(Boolean).length} of ${known.length} ${what}` : "";
    };
    return [
        share(
            stats.map((s) => (s.change == null ? null : s.change > 0)),
            "up today"
        ),
        share(
            stats.map((s) => (s.daily.length ? lastAbove(s.daily, PERIODS.smaSlow) : null)),
            `above their ${PERIODS.smaSlow}-day average`
        ),
        share(
            stats.map((s) => (s.daily.length ? lastAbove(s.daily, PERIODS.smaLong) : null)),
            `above their ${PERIODS.smaLong}-day`
        ),
    ]
        .filter(Boolean)
        .join(" · ");
}

// The list as a CSV download: moves in percent, to two places. Text that a spreadsheet would run as a formula is
// prefixed with ' so it stays text.
export function downloadCsv(name: string, stats: RowStat[], benchmark: string | null): void {
    const text = (v: string) => `"${(CSV_FORMULA.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const pct = (v: number | null | undefined) => (v == null ? "" : (v * 100).toFixed(2));
    const head = ["Symbol", "Name", "Exchange", "Price", "Currency", ...COLUMNS.map(([, l]) => `${l} %`)];
    if (benchmark) head.push(`3M vs ${benchmark} %`);
    head.push("From 52W high %", "Rel. volume", "ATR %", "Latest signal");
    const lines = stats.map((s) =>
        [
            text(s.item.symbol),
            text(s.item.name),
            text(s.item.exchange),
            s.price == null ? "" : String(s.price),
            text(s.currency ?? ""),
            ...COLUMNS.map(([c]) => pct(value(s, c))),
            ...(benchmark ? [pct(s.rs)] : []),
            pct(s.fromHigh),
            s.relVol == null ? "" : s.relVol.toFixed(2),
            pct(s.atrPct),
            text(s.signal ?? ""),
        ].join(",")
    );
    const url = URL.createObjectURL(
        new Blob([[head.map(text).join(","), ...lines].join("\r\n")], { type: "text/csv" })
    );
    const a = el("a", { href: url, download: `${name.replace(/[\\/:*?"<>|]+/g, "-")}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url)); // after the download has started
}
