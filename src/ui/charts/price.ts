// The instrument panel's price chart: price as a line over a faded area, price labels on the left, time labels
// underneath, and (for one day) the previous close dotted and labelled; volume bars, moving averages, Bollinger
// Bands and signal markers when those studies are on; and a benchmark, rebased to the first close, when one is chosen.

import type { Range, Series } from "../../data/market";
import { bollinger, PERIODS, sma } from "../../analysis/indicators";
import { type Signal, signalLabel, signals } from "../../analysis/signals";
import type { Study } from "../chart-options";
import { svg } from "../dom";
import { type Direction, percent } from "../format";
import {
    barWidth,
    empty,
    fade,
    LEFT,
    legend,
    path,
    barDate,
    DAY_S,
    isIntraday,
    type Point,
    hoverReadout,
    type Reading,
    points,
    RIGHT,
    ticks,
    timeLabel,
    W,
    xAxis,
} from "./shared";

const H = 320;
const TOP = 22; // room for the legend
const BOTTOM = 28; // room for time labels
const VOLUME_H = 46; // volume band, inside the plot's bottom
const PAD = 0.08; // headroom above and below the prices, as a share of their span
const PRICE_TICKS = 5;
const TIME_LABELS = 5;
const MARK_GAP = 6; // signal markers' distance from the line
const MARK_SIZE = 11;

export function priceChart(
    series: Series,
    opts: {
        range: Range;
        previousClose: number | null;
        dir: Direction;
        timeZone: string | null;
        label: (v: number) => string;
        studies: ReadonlySet<Study>;
        compare: { symbol: string; series: Series } | null;
    }
): SVGSVGElement {
    const root = svg("svg", { class: `chart ${opts.dir}`, viewBox: `0 0 ${W} ${H}`, role: "img" });
    const pts = points(series);
    if (pts.length < 2) return empty(root, H, "No prices for this period");

    const closes = pts.map((p) => p.c);
    const ma = opts.studies.has("ma")
        ? (
              [
                  ["study-a", PERIODS.smaFast],
                  ["study-c", PERIODS.smaSlow],
              ] as const
          ).map(([cls, n]) => ({ cls, n, line: sma(closes, n) }))
        : [];
    const bands = opts.studies.has("bollinger") ? bollinger(closes) : null;
    const prev = opts.range === "1d" ? opts.previousClose : null;
    const marks = opts.studies.has("signals")
        ? signals(
              closes,
              pts.map((p) => p.v)
          )
        : [];
    const marksAt = new Map<number, Signal[]>();
    const bench = opts.compare ? rebased(pts, points(opts.compare.series)) : null;
    for (const m of marks) marksAt.set(m.i, [...(marksAt.get(m.i) ?? []), m]);

    // The scale covers the prices and anything drawn over them.
    const values = closes.concat(
        prev ?? [],
        ...[...ma.map((m) => m.line), bands?.upper ?? [], bands?.lower ?? [], bench?.line ?? []].map((l) =>
            l.filter((v): v is number => v != null)
        )
    );
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    const pad = (hi - lo || hi * 0.01 || 1) * PAD;
    lo -= pad;
    hi += pad;
    const plotB = H - BOTTOM;
    const y = (v: number) => TOP + (plotB - TOP) * (1 - (v - lo) / (hi - lo));
    const x = xAxis(pts.length);

    for (const v of ticks(lo, hi, PRICE_TICKS)) {
        const ty = y(v);
        if (ty < TOP || ty > plotB) continue;
        root.append(
            svg("line", { class: "grid", x1: LEFT, y1: ty, x2: W - RIGHT, y2: ty }),
            svg("text", { class: "axis", x: LEFT - 8, y: ty + 4, "text-anchor": "end" }, opts.label(v))
        );
    }

    const tz = opts.timeZone ?? undefined;
    for (let k = 0; k < TIME_LABELS; k++) {
        const i = Math.round(((k + 0.5) / TIME_LABELS) * (pts.length - 1));
        root.append(
            svg(
                "text",
                { class: "axis", x: x(i), y: H - 8, "text-anchor": "middle" },
                timeLabel(pts[i].t, opts.range, tz)
            )
        );
    }

    const maxV = Math.max(...pts.map((p) => p.v));
    if (opts.studies.has("volume") && maxV > 0) {
        const bars = svg("g", { class: "volume" });
        const w = barWidth(pts.length);
        pts.forEach((p, i) => {
            if (!p.v) return;
            const h = (p.v / maxV) * VOLUME_H;
            const up = i === 0 || p.c >= pts[i - 1].c;
            bars.append(svg("rect", { class: up ? "up" : "down", x: x(i) - w / 2, y: plotB - h, width: w, height: h }));
        });
        root.append(bars);
    }

    const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.c).toFixed(1)}`).join(" ");
    const [defs, fill] = fade(opts.dir);
    root.append(
        defs,
        svg("polygon", { class: "area", points: `${LEFT},${plotB} ${line} ${x(pts.length - 1)},${plotB}`, fill })
    );

    const keys: [string, string][] = [];
    if (bands) {
        // The band as one shape: along the upper line, back along the lower.
        const start = bands.mid.findIndex((v) => v != null);
        if (start >= 0) {
            const at = (l: (number | null)[]) =>
                l.slice(start).map((v, i) => `${x(start + i).toFixed(1)},${y(v as number).toFixed(1)}`);
            root.append(
                svg("polygon", { class: "band", points: [...at(bands.upper), ...at(bands.lower).reverse()].join(" ") }),
                svg("path", { class: "study-b", d: path(bands.upper, x, y) }),
                svg("path", { class: "study-b", d: path(bands.lower, x, y) }),
                svg("path", { class: "study-b dashed", d: path(bands.mid, x, y) })
            );
            keys.push(["study-b", `BB ${PERIODS.bollinger.n}, ${PERIODS.bollinger.k}`]);
        }
    }
    for (const m of ma) {
        root.append(svg("path", { class: m.cls, d: path(m.line, x, y) }));
        keys.push([m.cls, `SMA ${m.n}`]);
    }
    if (bench && opts.compare) {
        root.append(svg("path", { class: "compare", d: path(bench.line, x, y) }));
        keys.push(["compare", `vs ${opts.compare.symbol}`]);
    }
    if (opts.studies.has("signals")) keys.push(["mark-up", "▲"], ["mark-down", "▼"], ["axis", "Signals"]);
    if (keys.length) legend(root, keys);

    if (prev != null) {
        const py = y(prev);
        root.append(
            svg("line", { class: "prev", x1: LEFT, y1: py, x2: W - RIGHT, y2: py }),
            svg(
                "text",
                { class: "prev-label", x: W - RIGHT, y: py - 7, "text-anchor": "end" },
                `Prev. close ${opts.label(prev)}`
            )
        );
    }
    root.append(
        svg("polyline", { class: "line", points: line }),
        svg("circle", { class: "dot", cx: x(pts.length - 1), cy: y(pts[pts.length - 1].c), r: 5 })
    );
    // ▲ under the line where the cross went up, ▼ over it where it went down.
    for (const m of marks) {
        const cx = x(m.i);
        const s = m.dir === "up" ? 1 : -1;
        const tip = y(pts[m.i].c) + s * MARK_GAP;
        const base = tip + s * MARK_SIZE;
        root.append(
            svg("polygon", {
                class: `signal-mark mark-${m.dir}`,
                points: `${cx},${tip} ${cx - MARK_SIZE / 2},${base} ${cx + MARK_SIZE / 2},${base}`,
            })
        );
    }
    // The readout follows the legend: the close, then each study's values in its colour.
    const when = barDate(pts, tz);
    const at = (v: number | null) => (v == null ? "—" : opts.label(v));
    hoverReadout(root, pts.length, x, TOP, plotB, (i) => {
        const dots: Reading["dots"] = [["dot", y(pts[i].c)]];
        const text: Reading["text"] = [
            ["axis", when(pts[i].t)],
            ["axis", "Close"],
            ["", opts.label(pts[i].c)],
        ];
        if (bench && opts.compare) {
            // Both as moves since the first bar they share, so they read against each other.
            const b = bench.line[i];
            const since = (v: number) => percent(v / closes[bench.base] - 1);
            if (i >= bench.base) text.push(["", since(pts[i].c)]);
            dots.push(["compare", b == null ? null : y(b)]);
            text.push(["compare", `${opts.compare.symbol} ${b == null || i < bench.base ? "—" : since(b)}`]);
        }
        if (bands) {
            const band = [bands.upper[i], bands.mid[i], bands.lower[i]];
            for (const v of band) dots.push(["study-b", v == null ? null : y(v)]);
            text.push(["study-b", band.map(at).join(" / ")]);
        }
        for (const m of ma) {
            const v = m.line[i];
            dots.push([m.cls, v == null ? null : y(v)]);
            text.push([m.cls, at(v)]);
        }
        return { dots, text, note: marksAt.get(i)?.map(signalLabel).join(" · ") };
    });
    root.setAttribute("aria-label", `Price from ${opts.label(closes[0])} to ${opts.label(closes[closes.length - 1])}`);
    return root;
}

// The benchmark's closes on the instrument's bars, scaled so both start at the instrument's first shared close:
// drawn on the same axis, the gap between the lines is the relative performance. Each bar takes the benchmark's
// latest close at or before it; daily and longer bars match by UTC day, as markets open at different hours.
function rebased(pts: Point[], other: Point[]): { line: (number | null)[]; base: number } {
    const at = isIntraday(pts) ? (t: number) => t : (t: number) => Math.floor(t / DAY_S);
    let j = -1;
    const raw = pts.map((p) => {
        while (j + 1 < other.length && at(other[j + 1].t) <= at(p.t)) j++;
        return j >= 0 ? other[j].c : null;
    });
    const base = raw.findIndex((v) => v != null);
    const from = base >= 0 ? raw[base] : null;
    const line = raw.map((v) => (v == null || from == null ? null : (pts[base].c * v) / from));
    return { line, base: Math.max(0, base) };
}
