// The instrument panel's price chart: price as a line over a faded area (or as candles), on a linear or log scale,
// price labels on the left, time labels underneath, and (for one day) the previous close dotted and labelled; volume
// bars, moving averages, Supertrend, parabolic SAR, Bollinger Bands, Keltner and Donchian channels, support and
// resistance, signal markers and dividend and split markers when those studies are on; the user's marked prices; and up to three comparisons, rebased to the first close, when the
// price labels turn to percent from the start. Under a mouse, a tag on the price axis follows the pointer, and a drag
// measures the move between two bars.

import type { Range, Series } from "../../data/market";
import {
    barsPerYear,
    bollinger,
    DAY_S,
    donchian,
    ema,
    isIntraday,
    keltner,
    type Line,
    levels,
    parabolicSar,
    PERIODS,
    rebase,
    sma,
    supertrend,
    vwap,
} from "../../analysis/indicators";
import { type Signal, signalLabel } from "../../analysis/signals";
import { clamp, invLerp, lerp } from "../../core/math";
import type { Study } from "../common/chart-options";
import { svg } from "../common/dom";
import { type Direction, percent } from "../common/format";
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
    seriesSignals,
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
const SAR_R = 1.6; // a parabolic SAR dot's radius

const DAILY_PER_YEAR = 200; // bars a year above which they're daily, so SMA 200 is the 200-day average
const TAG_H = 18; // the price axis tag's height

// The comparisons' classes, in order (instrument.css); a chart takes as many comparisons as there are.
export const COMPARE_CLASSES = ["compare", "compare-b", "compare-c"] as const;

// A study drawn over the price: its legend key and label, its lines (or dots), and `value` when the readout should
// show one line's values rather than each line's (Supertrend, split by side into two).
type Overlay = { cls: string; label: string; lines: { cls: string; line: Line; dots?: boolean }[]; value?: Line };

// Mouse-only extras (touch keeps its drag for the hover readout): a tag on the price axis at the pointer's height,
// with `tag`'s text (the price there and its gap to the latest close), and a drag across the plot that shades the
// bars between and labels them with `measure`'s [direction, text]. A click without a drag clears the shading.
function pointerTools(
    root: SVGSVGElement,
    o: {
        n: number;
        x: (i: number) => number;
        plotB: number;
        valueAt: (sy: number) => number;
        tag: (v: number) => string;
        measure: (a: number, b: number) => [Direction, string];
    }
): void {
    const tagBox = svg("rect", { class: "y-tag", x: 0, width: LEFT - 2, height: TAG_H, rx: 3 });
    const tagText = svg("text", { class: "y-tag-label", x: LEFT - 6, "text-anchor": "end" });
    const tag = svg("g", { visibility: "hidden", "aria-hidden": "true" }, tagBox, tagText);
    const band = svg("rect", { class: "measure", y: TOP, height: o.plotB - TOP });
    const bandText = svg("text", { class: "measure-label", y: TOP + 14, "text-anchor": "middle" });
    const shade = svg("g", { visibility: "hidden", "aria-hidden": "true" }, band, bandText);
    root.append(shade, tag);
    let from: number | null = null;

    // The pointer in viewBox units; the viewBox keeps the aspect, so each axis scales alone.
    const at = (e: PointerEvent) => {
        const box = root.getBoundingClientRect();
        return { sx: ((e.clientX - box.left) / box.width) * W, sy: ((e.clientY - box.top) / box.height) * H };
    };
    const bar = (sx: number) => clamp(Math.round(invLerp(LEFT, W - RIGHT, sx) * (o.n - 1)), 0, o.n - 1);

    root.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        const { sx, sy } = at(e);
        if (sy < TOP || sy > o.plotB) tag.setAttribute("visibility", "hidden");
        else {
            tagBox.setAttribute("y", String(sy - TAG_H / 2));
            tagText.setAttribute("y", String(sy + 4));
            tagText.textContent = o.tag(o.valueAt(sy));
            tag.setAttribute("visibility", "visible");
        }
        if (from == null || !(e.buttons & 1)) return;
        const [a, b] = [Math.min(from, bar(sx)), Math.max(from, bar(sx))];
        if (a === b) return shade.setAttribute("visibility", "hidden");
        const [dir, text] = o.measure(a, b);
        band.setAttribute("x", String(o.x(a)));
        band.setAttribute("width", String(o.x(b) - o.x(a)));
        bandText.setAttribute("x", String((o.x(a) + o.x(b)) / 2));
        bandText.setAttribute("class", `measure-label ${dir}`);
        bandText.textContent = text;
        shade.setAttribute("visibility", "visible");
    });
    root.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        from = bar(at(e).sx);
        shade.setAttribute("visibility", "hidden");
        root.setPointerCapture(e.pointerId);
    });
    root.addEventListener("pointerup", () => (from = null));
    root.addEventListener("pointerleave", () => tag.setAttribute("visibility", "hidden"));
}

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
    // Lines over the price, each with a legend key (`cls`) and its values in the hover readout: SMA 20 and 50, with
    // SMA 200 on daily bars (the long-term trend) and VWAP over one day; EMA 20 and 50; Supertrend, in the colour of
    // its side; parabolic SAR as dots; Keltner and Donchian channels.
    const times = pts.map((p) => p.t);
    const [highs, lows] = [pts.map((p) => p.h), pts.map((p) => p.l)];
    const daily = !isIntraday(times) && barsPerYear(times) > DAILY_PER_YEAR;
    const over: Overlay[] = [];
    const one = (cls: string, label: string, line: Line): Overlay => ({ cls, label, lines: [{ cls, line }] });
    if (opts.studies.has("ma")) {
        over.push(
            one("study-a", `SMA ${PERIODS.smaFast}`, sma(closes, PERIODS.smaFast)),
            one("study-c", `SMA ${PERIODS.smaSlow}`, sma(closes, PERIODS.smaSlow))
        );
        if (daily && pts.length > PERIODS.smaLong)
            over.push(one("study-m", `SMA ${PERIODS.smaLong}`, sma(closes, PERIODS.smaLong)));
        if (opts.range === "1d" && isIntraday(times))
            over.push(
                one(
                    "study-m",
                    "VWAP",
                    vwap(
                        highs,
                        lows,
                        closes,
                        pts.map((p) => p.v)
                    )
                )
            );
    }
    if (opts.studies.has("ema"))
        over.push(
            one("study-a dashed", `EMA ${PERIODS.smaFast}`, ema(closes, PERIODS.smaFast)),
            one("study-c dashed", `EMA ${PERIODS.smaSlow}`, ema(closes, PERIODS.smaSlow))
        );
    if (opts.studies.has("supertrend")) {
        const st = supertrend(highs, lows, closes);
        // Split by side; each side's line runs one bar into the next, so a flip reads as a step, not a gap.
        const side = (d: 1 | -1) => st.line.map((v, i) => (st.dir[i] === d || st.dir[i - 1] === d ? v : null));
        over.push({
            cls: "trend-up",
            label: `Supertrend ${PERIODS.supertrend.n}, ${PERIODS.supertrend.k}`,
            lines: [
                { cls: "trend-up", line: side(1) },
                { cls: "trend-down", line: side(-1) },
            ],
            value: st.line,
        });
    }
    if (opts.studies.has("sar"))
        over.push({
            cls: "study-b",
            label: "SAR",
            lines: [{ cls: "study-b", line: parabolicSar(highs, lows), dots: true }],
        });
    if (opts.studies.has("keltner")) {
        const k = keltner(highs, lows, closes);
        const { n, k: mult } = PERIODS.keltner;
        over.push({
            cls: "study-a",
            label: `KC ${n}, ${mult}`,
            lines: [
                { cls: "study-a dotted", line: k.upper },
                { cls: "study-a dotted", line: k.lower },
            ],
        });
    }
    if (opts.studies.has("donchian")) {
        const d = donchian(highs, lows);
        over.push({
            cls: "study-c",
            label: `DC ${PERIODS.donchian}`,
            lines: [
                { cls: "study-c dotted", line: d.upper },
                { cls: "study-c dotted", line: d.lower },
            ],
        });
    }
    const bands = opts.studies.has("bollinger") ? bollinger(closes) : null;
    const prev = opts.range === "1d" ? opts.previousClose : null;
    const marks = opts.studies.has("signals") ? seriesSignals(series, pts) : [];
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
        ...[
            ...over.flatMap((o) => o.lines.map((l) => l.line)),
            bands?.upper ?? [],
            bands?.lower ?? [],
            ...benches.map((b) => b.line),
        ].map((l) => l.filter((v): v is number => v != null))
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

    // Tick labels have only the decimals they need ("¥4,000", not "¥4,000.00"), so they fit in LEFT. With
    // comparisons they're round percentages from the first close, the scale the lines share.
    const base = closes[0];
    const asPercent = benches.length > 0 && base > 0;
    const fromBase = (v: number) => (v / base - 1) * 100;
    const tickValues = asPercent
        ? ticks(fromBase(lo), fromBase(hi), PRICE_TICKS).map((p) => base * (1 + p / 100))
        : log
          ? logTicks(lo, hi, PRICE_TICKS)
          : ticks(lo, hi, PRICE_TICKS);
    const decimals = (v: number) => (String(Number(v.toFixed(10))).split(".")[1] ?? "").length;
    const digits = Math.min(4, Math.max(...tickValues.map(decimals)));
    const tickLabel = (v: number) => {
        if (!asPercent) return opts.label(v, digits);
        const p = Number(fromBase(v).toFixed(6));
        return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p).toLocaleString()}%`;
    };
    for (const v of tickValues) {
        const ty = y(v);
        if (ty < TOP || ty > plotB) continue;
        root.append(
            svg("line", { class: "grid", x1: LEFT, y1: ty, x2: W - RIGHT, y2: ty }),
            svg("text", { class: "axis", x: LEFT - 8, y: ty + 4, "text-anchor": "end" }, tickLabel(v))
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
    for (const o of over) {
        for (const l of o.lines) {
            if (!l.dots) root.append(svg("path", { class: l.cls, d: path(l.line, x, y) }));
            else
                l.line.forEach((v, i) => {
                    if (v != null) root.append(svg("circle", { class: `sar ${l.cls}`, cx: x(i), cy: y(v), r: SAR_R }));
                });
        }
        keys.push([o.cls, o.label]);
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
        for (const o of over) {
            const vs = o.value ? [o.value[i]] : o.lines.map((l) => l.line[i]);
            for (const v of vs) dots.push([o.cls, v == null ? null : y(v)]);
            text.push([o.cls, vs.map(at).join(" / ")]);
        }
        const notes = [...(marksAt.get(i)?.map(signalLabel) ?? []), ...(eventsAt.get(i) ?? [])];
        return { dots, text, note: notes.join(" · ") || undefined };
    });
    pointerTools(root, {
        n: pts.length,
        x,
        plotB,
        valueAt: (sy) => {
            const fv = lerp(f(lo), f(hi), invLerp(plotB, TOP, sy));
            return log ? Math.exp(fv) : fv;
        },
        tag: (v) => `${opts.label(v)} ${percent(v / closes[closes.length - 1] - 1)}`,
        measure: (a, b) => {
            const days = Math.round((pts[b].t - pts[a].t) / DAY_S);
            const move = pts[b].c / pts[a].c - 1;
            return [move >= 0 ? "up" : "down", `${percent(move)} · ${b - a} bars · ${days} days`];
        },
    });
    root.setAttribute("aria-label", `Price from ${opts.label(closes[0])} to ${opts.label(closes[closes.length - 1])}`);
    return root;
}
