// The Correlation view: how closely each pair's daily moves have followed each other.

import { correlation, QUARTER_BARS } from "../../analysis/performance";
import { el } from "../../components/dom";
import { ratio } from "../../lib/format";
import { HEAT_RANGE, type RowStat } from "./shared";

const CORRELATION_MAX = 12; // instruments in the matrix: more don't fit a panel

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
