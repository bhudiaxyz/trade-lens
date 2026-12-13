// The instrument panel's price chart: price as a line over a faded area (or as candles), on a linear or log scale,
// price labels on the left, time labels underneath, and (for one day) the previous close dotted and labelled; volume
// bars, moving averages, Bollinger Bands, support and resistance, signal markers and dividend and split markers when
// those studies are on; the user's marked prices; and up to three comparisons, rebased to the first close.

import type { Range, Series } from "../../data/market";
import { bollinger, levels, PERIODS, rebase, sma } from "../../analysis/indicators";
import { type Signal, signalLabel, signals } from "../../analysis/signals";
import { invLerp, lerp } from "../../core/math";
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
    hoverReadout,
    type Reading,
    points,
    RIGHT,
    logTicks,
    ticks,
    timeLabel,
    TOP,
    W,
    xAxis,
} from "./shared";

const H = 320;
const BOTTOM = 28; // room for time labels
const VOLUME_H = 46; // volume band, inside the plot's bottom
const PAD = 0.08; // headroom above and below the prices, as a share of their span
const PRICE_TICKS = 5;
const TIME_LABELS = 5;
const MARK_GAP = 6; // signal markers' distance from the line
const MARK_SIZE = 11;
const LEVELS_SHOWN = 3; // support and resistance lines, the most touched
const LABEL_GAP = 20; // a line's label is left off if it would overlap another's
const EVENT_Y = 12; // dividend and split letters' height above the plot's bottom

// The comparisons' classes, in order (instrument.css); a chart takes as many comparisons as there are.
export const COMPARE_CLASSES = ["compare", "compare-b", "compare-c"] as const;

export function priceChart(
    series: Series,
    opts: {
        range: Range;
        previousClose: number | null;
        dir: Direction;
        timeZone: string | null;
        label: (v: number, digits?: number) => string; // digits: decimals, 2 unless given
        studies: ReadonlySet<Study>;
        compare: { symbol: string; series: Series }[]; // at most COMPARE_CLASSES.length
        marked: readonly number[]; // the user's prices, drawn as lines
    }
): SVGSVGElement {
    const root = svg("svg", { class: `chart ${opts.dir}`, viewBox: `0 0 ${W} ${H}`, role: "img" });
    const pts = points(series);
    if (pts.length < 2) return empty(root, H, "No prices for this period");

    const closes = pts.map((p) => p.c);
    // Candles need opens, highs and lows; a function deployed before it sent them gets the line.
    const candles = opts.studies.has("candles") && series.o != null;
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
              pts.map((p) => p.v),
              series.o ? { o: pts.map((p) => p.o), h: pts.map((p) => p.h), l: pts.map((p) => p.l) } : undefined
          )
        : [];
    const marksAt = new Map<number, Signal[]>();
    const benches = opts.compare.slice(0, COMPARE_CLASSES.length).map((c, k) => {
        const other = points(c.series);
        const { line, base } = rebase(
            pts.map((p) => p.t),
            closes,
            other.map((p) => p.t),
            other.map((p) => p.c)
        );
        return { symbol: c.symbol, cls: COMPARE_CLASSES[k], line, base };
    });
    // Each dividend or split on the last bar at or before its day.
    const eventsAt = new Map<number, string[]>();
    if (opts.studies.has("events")) {
        let i = 0;
        for (const e of series.events ?? []) {
            if (e.t < pts[0].t || e.t > pts[pts.length - 1].t) continue;
            while (i + 1 < pts.length && pts[i + 1].t <= e.t) i++;
            const text = e.kind === "dividend" ? `Dividend ${opts.label(e.amount)}` : `Split ${e.ratio}`;
            eventsAt.set(i, [...(eventsAt.get(i) ?? []), text]);
        }
    }
    for (const m of marks) marksAt.set(m.i, [...(marksAt.get(m.i) ?? []), m]);

    // The scale covers the prices and anything drawn over them.
    const values = closes.concat(
        prev ?? [],
        candles ? pts.flatMap((p) => [p.h, p.l]) : [],
        ...[...ma.map((m) => m.line), bands?.upper ?? [], bands?.lower ?? [], ...benches.map((b) => b.line)].map((l) =>
            l.filter((v): v is number => v != null)
        )
    );
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    // Log: equal moves in percent get equal heights, for long ranges; it needs every value above zero.
    const log = opts.studies.has("log") && lo > 0;
    const f = log ? Math.log : (v: number) => v;
    const pad = (f(hi) - f(lo) || Math.abs(f(hi)) * 0.01 || 1) * PAD;
    [lo, hi] = log ? [lo * Math.exp(-pad), hi * Math.exp(pad)] : [lo - pad, hi + pad];
    const plotB = H - BOTTOM;
    const y = (v: number) => lerp(plotB, TOP, invLerp(f(lo), f(hi), f(v)));
    const x = xAxis(pts.length);

    // Tick labels have only the decimals they need ("¥4,000", not "¥4,000.00"), so they fit in LEFT.
    const tickValues = log ? logTicks(lo, hi, PRICE_TICKS) : ticks(lo, hi, PRICE_TICKS);
    const decimals = (v: number) => (String(Number(v.toFixed(10))).split(".")[1] ?? "").length;
    const digits = Math.min(4, Math.max(...tickValues.map(decimals)));
    for (const v of tickValues) {
        const ty = y(v);
        if (ty < TOP || ty > plotB) continue;
        root.append(
            svg("line", { class: "grid", x1: LEFT, y1: ty, x2: W - RIGHT, y2: ty }),
            svg("text", { class: "axis", x: LEFT - 8, y: ty + 4, "text-anchor": "end" }, opts.label(v, digits))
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
    if (!candles) {
        const [defs, fill] = fade(opts.dir);
        root.append(
            defs,
            svg("polygon", { class: "area", points: `${LEFT},${plotB} ${line} ${x(pts.length - 1)},${plotB}`, fill })
        );
    } else {
        // A wick from low to high, and a body from open to close: green where it closed at or above the open.
        const group = svg("g", { class: "candles" });
        const w = barWidth(pts.length);
        pts.forEach((p, i) => {
            const cls = p.c >= p.o ? "up" : "down";
            const top = y(Math.max(p.o, p.c));
            group.append(
                svg("line", { class: cls, x1: x(i), y1: y(p.h), x2: x(i), y2: y(p.l) }),
                svg("rect", {
                    class: cls,
                    x: x(i) - w / 2,
                    y: top,
                    width: w,
                    height: Math.max(1, y(Math.min(p.o, p.c)) - top),
                })
            );
        });
        root.append(group);
    }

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
    for (const b of benches) {
        root.append(svg("path", { class: b.cls, d: path(b.line, x, y) }));
        keys.push([b.cls, `vs ${b.symbol}`]);
    }
    // Support and resistance from this chart's swings, and the user's own prices; only those inside the scale, so a
    // far-off one doesn't squash the prices.
    const lines: [string, number, string][] = [
        ...(opts.studies.has("levels")
            ? levels(
                  pts.map((p) => p.h),
                  pts.map((p) => p.l),
                  LEVELS_SHOWN
              ).map((l): [string, number, string] => [
                  "level",
                  l.price,
                  `${opts.label(l.price)} · ${l.touches} touches`,
              ])
            : []),
        ...opts.marked.map((v): [string, number, string] => ["marked", v, `Yours ${opts.label(v)}`]),
    ];
    // The user's own lines are labelled first; a level's label that would overlap one already placed is left off.
    const labelled: number[] = [];
    for (const [cls, v, text] of lines.filter(([, v]) => v >= lo && v <= hi).reverse()) {
        const ly = y(v);
        root.append(svg("line", { class: cls, x1: LEFT, y1: ly, x2: W - RIGHT, y2: ly }));
        if (labelled.some((at) => Math.abs(at - ly) < LABEL_GAP)) continue;
        root.append(svg("text", { class: `${cls}-label`, x: LEFT + 6, y: ly - 4 }, text));
        labelled.push(ly);
    }
    if (opts.studies.has("levels")) keys.push(["level", "Support & resistance"]);
    for (const [i, texts] of eventsAt) {
        const letter = texts.every((t) => t.startsWith("Split")) ? "S" : "D";
        root.append(svg("text", { class: "event-mark", x: x(i), y: plotB - EVENT_Y, "text-anchor": "middle" }, letter));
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
    if (!candles) {
        root.append(
            svg("polyline", { class: "line", points: line }),
            svg("circle", { class: "dot", cx: x(pts.length - 1), cy: y(pts[pts.length - 1].c), r: 5 })
        );
    }
    // ▲ under the line where the cross went up, ▼ over it where it went down.
    for (const m of marks) {
        const cx = x(m.i);
        const s = m.dir === "up" ? 1 : -1;
        const p = pts[m.i];
        const tip = y(candles ? (m.dir === "up" ? p.l : p.h) : p.c) + s * MARK_GAP; // clear of the candle's wick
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
        const p = pts[i];
        const text: Reading["text"] = [["axis", when(p.t)]];
        if (candles) {
            for (const [k, v] of [
                ["O", p.o],
                ["H", p.h],
                ["L", p.l],
                ["C", p.c],
            ] as const)
                text.push(["axis", k], ["", opts.label(v)]);
        } else text.push(["axis", "Close"], ["", opts.label(p.c)]);
        // With comparisons, each as its move since the first bar it shares with this one, so they read against it.
        benches.forEach((bench, k) => {
            const b = bench.line[i];
            const since = (v: number) => percent(v / closes[bench.base] - 1);
            if (k === 0 && i >= bench.base) text.push(["", since(pts[i].c)]);
            dots.push([bench.cls, b == null ? null : y(b)]);
            text.push([bench.cls, `${bench.symbol} ${b == null || i < bench.base ? "—" : since(b)}`]);
        });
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
        const notes = [...(marksAt.get(i)?.map(signalLabel) ?? []), ...(eventsAt.get(i) ?? [])];
        return { dots, text, note: notes.join(" · ") || undefined };
    });
    root.setAttribute("aria-label", `Price from ${opts.label(closes[0])} to ${opts.label(closes[closes.length - 1])}`);
    return root;
}
