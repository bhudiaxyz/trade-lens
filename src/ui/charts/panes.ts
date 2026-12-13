// Indicator panes under the price chart, on the same time axis: RSI with its oversold and overbought lines, MACD
// with its histogram, annualised volatility, and the drawdown from the highest close so far.

import type { Series } from "../../data/market";
import { barsPerYear, drawdown, type Line, macd, PERIODS, rsi, RSI_BANDS, volatility } from "../../analysis/indicators";
import { invLerp, lerp } from "../../core/math";
import type { PaneStudy } from "../chart-options";
import { svg } from "../dom";
import {
    barDate,
    barWidth,
    empty,
    hoverReadout,
    LEFT,
    legend,
    path,
    points,
    RIGHT,
    ticks,
    TOP,
    W,
    xAxis,
} from "./shared";

const H = 120;
const BOTTOM = 8;
const PAD = 0.1; // headroom, as a share of the values' span
const VALUE_TICKS = 3; // gridlines on a pane without fixed guides

type Plot = { title: string; lines: [string, Line][]; hist?: Line; guides: number[]; scale?: [number, number] };

function plot(study: PaneStudy, closes: number[], times: number[]): Plot {
    const { rsi: rsiN, macd: m, volatility: volN } = PERIODS;
    if (study === "rsi")
        return { title: `RSI ${rsiN}`, lines: [["study-a", rsi(closes)]], guides: [...RSI_BANDS], scale: [0, 100] };
    if (study === "macd") {
        const r = macd(closes);
        return {
            title: `MACD ${m.fast}, ${m.slow}, ${m.signal}`,
            lines: [
                ["study-a", r.macd],
                ["study-c", r.signal],
            ],
            hist: r.hist,
            guides: [0],
        };
    }
    if (study === "drawdown")
        return { title: "Drawdown from the high so far (%)", lines: [["study-b", drawdown(closes)]], guides: [0] };
    return {
        title: `Volatility ${volN} (annualised %)`,
        lines: [["study-a", volatility(closes, barsPerYear(times))]],
        guides: [],
    };
}

export function studyPane(series: Series, study: PaneStudy, timeZone: string | null): SVGSVGElement {
    const root = svg("svg", { class: "chart pane", viewBox: `0 0 ${W} ${H}`, role: "img" });
    const pts = points(series);
    const p = plot(
        study,
        pts.map((pt) => pt.c),
        pts.map((pt) => pt.t)
    );
    const fmt = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 2 });

    let [lo, hi] = p.scale ?? [0, 0];
    let guides = p.guides;
    if (!p.scale) {
        const all = [...p.lines.flatMap(([, l]) => l), ...(p.hist ?? [])].filter((v): v is number => v != null);
        if (!all.length) return empty(root, H, `${p.title}: not enough history for this range`);
        lo = Math.min(...all, ...guides);
        hi = Math.max(...all, ...guides);
        const pad = (hi - lo || 1) * PAD;
        lo -= pad;
        hi += pad;
        if (study === "volatility" || study === "drawdown") guides = ticks(lo, hi, VALUE_TICKS);
    }
    const y = (v: number) => lerp(H - BOTTOM, TOP, invLerp(lo, hi, v));
    const x = xAxis(pts.length);

    for (const g of guides) {
        root.append(
            svg("line", { class: "grid", x1: LEFT, y1: y(g), x2: W - RIGHT, y2: y(g) }),
            svg("text", { class: "axis", x: LEFT - 8, y: y(g) + 4, "text-anchor": "end" }, fmt(g))
        );
    }
    if (p.hist) {
        const bars = svg("g", { class: "volume" });
        const w = barWidth(pts.length);
        p.hist.forEach((v, i) => {
            if (v == null) return;
            const [a, b] = [y(0), y(v)];
            bars.append(
                svg("rect", {
                    class: v >= 0 ? "up" : "down",
                    x: x(i) - w / 2,
                    y: Math.min(a, b),
                    width: w,
                    height: Math.abs(a - b),
                })
            );
        });
        root.append(bars);
    }
    for (const [cls, l] of p.lines) root.append(svg("path", { class: cls, d: path(l, x, y) }));

    const when = barDate(pts, timeZone ?? undefined);
    hoverReadout(root, pts.length, x, TOP, H - BOTTOM, (i) => ({
        dots: p.lines.map(([cls, l]) => [cls, l[i] == null ? null : y(l[i])]),
        text: [
            ["axis", when(pts[i].t)],
            ...p.lines.map(([cls, l]): [string, string] => [cls, l[i] == null ? "—" : fmt(l[i])]),
        ],
    }));

    const latest = p.lines.map(([cls, l]) => [cls, [...l].reverse().find((v) => v != null)] as const);
    legend(root, [
        ["axis", p.title],
        ...latest.flatMap(([cls, v]) => (v == null ? [] : [[cls, fmt(v)] as [string, string]])),
    ]);
    const first = latest[0][1];
    root.setAttribute("aria-label", first == null ? p.title : `${p.title}, latest ${fmt(first)}`);
    return root;
}
