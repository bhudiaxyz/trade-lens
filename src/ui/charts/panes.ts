// Indicator panes under the price chart, on the same time axis: ADX with its DI lines; RSI, the stochastic, Williams
// %R, CCI and MFI with their oversold and overbought lines; MACD with its histogram; rate of change; ATR; annualised
// volatility; the drawdown from the highest close so far; and on-balance volume, Chaikin money flow and the
// accumulation/distribution line.

import type { Series } from "../../data/market";
import {
    accumulation,
    ADX_TREND,
    adx,
    atr,
    barsPerYear,
    cci,
    CCI_BANDS,
    cmf,
    drawdown,
    type Line,
    macd,
    mfi,
    obv,
    PERIODS,
    roc,
    rsi,
    RSI_BANDS,
    STOCHASTIC_BANDS,
    stochastic,
    volatility,
    WILLIAMS_BANDS,
    williamsR,
} from "../../analysis/indicators";
import { invLerp, lerp } from "../../core/math";
import type { PaneStudy } from "../common/chart-options";
import { svg } from "../common/dom";
import { compact } from "../common/format";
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
    type Point,
    xAxis,
} from "./shared";

const H = 120;
const BOTTOM = 8;
const PAD = 0.1; // headroom, as a share of the values' span
const VALUE_TICKS = 3; // gridlines on a pane without fixed guides

// `ticked`: gridlines spread over the values, for a pane without fixed guides; `volume`: needs the bars' volume.
type Plot = {
    title: string;
    lines: [string, Line][];
    hist?: Line;
    guides: number[];
    scale?: [number, number];
    ticked?: boolean;
    volume?: boolean;
    fmt?: (v: number) => string;
};

function plot(study: PaneStudy, pts: Point[]): Plot {
    const { rsi: rsiN, macd: m, volatility: volN } = PERIODS;
    const [c, h, l, v] = [pts.map((p) => p.c), pts.map((p) => p.h), pts.map((p) => p.l), pts.map((p) => p.v)];
    switch (study) {
        case "rsi":
            return { title: `RSI ${rsiN}`, lines: [["study-a", rsi(c)]], guides: [...RSI_BANDS], scale: [0, 100] };
        case "macd": {
            const r = macd(c);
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
        case "adx": {
            const r = adx(h, l, c);
            return {
                title: `ADX ${PERIODS.adx}, +DI, −DI`,
                lines: [
                    ["study-c", r.adx],
                    ["mark-up", r.plus],
                    ["mark-down", r.minus],
                ],
                guides: [ADX_TREND],
            };
        }
        case "stochastic": {
            const r = stochastic(h, l, c);
            const { n, d } = PERIODS.stochastic;
            return {
                title: `Stochastic ${n}, ${d}`,
                lines: [
                    ["study-a", r.k],
                    ["study-c", r.d],
                ],
                guides: [...STOCHASTIC_BANDS],
                scale: [0, 100],
            };
        }
        case "roc":
            return { title: `Rate of change ${PERIODS.roc} (%)`, lines: [["study-a", roc(c)]], guides: [0] };
        case "williams":
            return {
                title: `Williams %R ${PERIODS.williams}`,
                lines: [["study-a", williamsR(h, l, c)]],
                guides: [...WILLIAMS_BANDS],
                scale: [-100, 0],
            };
        case "cci":
            return { title: `CCI ${PERIODS.cci}`, lines: [["study-a", cci(h, l, c)]], guides: [...CCI_BANDS] };
        case "atr":
            return { title: `ATR ${PERIODS.atr}`, lines: [["study-b", atr(h, l, c)]], guides: [], ticked: true };
        case "drawdown":
            return {
                title: "Drawdown from the high so far (%)",
                lines: [["study-b", drawdown(c)]],
                guides: [0],
                ticked: true,
            };
        case "obv":
            return {
                title: "On-balance volume",
                lines: [["study-a", obv(c, v)]],
                guides: [],
                ticked: true,
                volume: true,
                fmt: compact,
            };
        case "mfi":
            return {
                title: `MFI ${PERIODS.mfi}`,
                lines: [["study-a", mfi(h, l, c, v)]],
                guides: [...STOCHASTIC_BANDS],
                scale: [0, 100],
                volume: true,
            };
        case "cmf":
            return {
                title: `Chaikin money flow ${PERIODS.cmf}`,
                lines: [["study-a", cmf(h, l, c, v)]],
                guides: [0],
                volume: true,
            };
        case "ad":
            return {
                title: "Accumulation/distribution",
                lines: [["study-a", accumulation(h, l, c, v)]],
                guides: [],
                ticked: true,
                volume: true,
                fmt: compact,
            };
        case "volatility":
            return {
                title: `Volatility ${volN} (annualised %)`,
                lines: [["study-a", volatility(c, barsPerYear(pts.map((p) => p.t)))]],
                guides: [],
                ticked: true,
            };
    }
}

export function studyPane(series: Series, study: PaneStudy, timeZone: string | null): SVGSVGElement {
    const root = svg("svg", { class: "chart pane", viewBox: `0 0 ${W} ${H}`, role: "img" });
    const pts = points(series);
    const p = plot(study, pts);
    const fmt = p.fmt ?? ((v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 2 }));
    if (p.volume && !pts.some((pt) => pt.v > 0)) return empty(root, H, `${p.title}: no volume for this instrument`);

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
        if (p.ticked) guides = ticks(lo, hi, VALUE_TICKS);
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
