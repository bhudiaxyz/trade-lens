// Pieces shared by the SVG charts. Colour comes from CSS classes (.up, .down, .flat, .study-a, ...), so the charts
// follow the theme.

import type { Range, Series } from "../../data/market";

import { isIntraday, type Line } from "../../analysis/indicators";
import { type Signal, signals } from "../../analysis/signals";
import { clamp, invLerp, lerp } from "../../core/math";

import { svg } from "../common/dom";

import { chartDate, dayMonth, type Direction, fromUnix } from "../common/format";

// The price chart and the panes under it share a width and side margins, so their time axes line up.
export const W = 800;

export const LEFT = 64; // room for price labels
export const RIGHT = 12;

export const BAR_FILL = 0.7; // a volume or histogram bar's share of its slot

export const TOP = 22; // the legend's row, above every chart's plot

const LEGEND_Y = 14; // its baseline

const HOVER = "trade-lens:hover"; // CustomEvent<number | null>: the pointer's x in viewBox units, or null when it leaves

let ids = 0; // gradient ids must be unique per document

export type Point = { t: number; c: number; v: number; o: number; h: number; l: number }; // o, h, l: c if unknown

export type Reading = { dots: [string, number | null][]; text: [string, string][]; note?: string }; // see hoverReadout

// The points with a close, in order; providers leave gaps (null) for bars with no trade.
export function points(series: Series): Point[] {
    const out: Point[] = [];
    series.t.forEach((t, i) => {
        const c = series.c[i];
        if (c == null) return;
        const [o, h, l] = [series.o?.[i] ?? c, series.h?.[i] ?? c, series.l?.[i] ?? c];
        out.push({ t, c, v: series.v[i] ?? 0, o, h: Math.max(h, o, c), l: Math.min(l, o, c) });
    });
    return out;
}

// The signals on a series' points, with gaps only where the source sends opens (points() fills them in otherwise).
export function seriesSignals(series: Series, pts: Point[] = points(series)): Signal[] {
    return signals(
        pts.map((p) => p.c),
        pts.map((p) => p.v),
        series.o ? { o: pts.map((p) => p.o), h: pts.map((p) => p.h), l: pts.map((p) => p.l) } : undefined
    );
}

// x for the i-th of n points across the plot.
export const xAxis =
    (n: number) =>
    (i: number): number =>
        lerp(LEFT, W - RIGHT, i / Math.max(1, n - 1));

export const barWidth = (n: number): number => Math.max(1, ((W - LEFT - RIGHT) / n) * BAR_FILL);

// A vertical fade for the area under a price line; returns its defs and the fill to use.
export function fade(dir: Direction): [SVGDefsElement, string] {
    const id = `fade-${dir}-${++ids}`;
    const gradient = svg(
        "linearGradient",
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        svg("stop", { offset: "0%", class: "fade-top" }),
        svg("stop", { offset: "100%", class: "fade-bottom" })
    );
    return [svg("defs", {}, gradient), `url(#${id})`];
}

// Round tick values covering [lo, hi], about `count` of them.
export function ticks(lo: number, hi: number, count: number): number[] {
    const span = hi - lo || Math.abs(hi) || 1;
    const mag = 10 ** Math.floor(Math.log10(span / count));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Number(v.toFixed(10)));
    return out;
}

// About `count` round values spread evenly on a log scale over [lo, hi] (lo > 0), at two significant figures.
export function logTicks(lo: number, hi: number, count: number): number[] {
    const out = new Set<number>();
    for (let k = 0; k <= count; k++) out.add(Number((lo * (hi / lo) ** (k / count)).toPrecision(2)));
    return [...out];
}

export function timeLabel(unix: number, range: Range, timeZone: string | undefined): string {
    if (range === "1mo" || range === "6mo" || range === "ytd") return dayMonth(unix, timeZone);
    const o: Intl.DateTimeFormatOptions =
        range === "1d"
            ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
            : range === "5d"
              ? { weekday: "short" }
              : range === "1y"
                ? { month: "short" }
                : { year: "numeric" };
    return fromUnix(unix).toLocaleString(undefined, { ...o, timeZone: range === "1d" ? "UTC" : timeZone });
}

// A path through an indicator line, broken where it's null (warm-up).
export function path(line: Line, x: (i: number) => number, y: (v: number) => number): string {
    let d = "";
    let pen = false;
    line.forEach((v, i) => {
        if (v == null) pen = false;
        else {
            d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
            pen = true;
        }
    });
    return d;
}

// A row of coloured labels in the top-left corner: [css class, text] each.
export function legend(root: SVGSVGElement, items: [string, string][]): void {
    const text = svg("text", { class: "legend", x: LEFT + 6, y: LEGEND_Y });
    items.forEach(([cls, label], i) => text.append(...spaced(svg("tspan", { class: cls, dx: i ? 10 : 0 }, label), i)));
    root.append(text);
}

// A text piece after the first gets a real space before it too, so the text reads (and copies) as separate words.
const spaced = (tspan: SVGTSpanElement, i: number): (string | SVGTSpanElement)[] => (i ? [" ", tspan] : [tspan]);

// Bars as one path per class rather than a rect each, so a long range stays a handful of elements:
// [class, x, y, width, height] each.
export function barPaths(bars: [string, number, number, number, number][]): SVGPathElement[] {
    const d = new Map<string, string>();
    for (const [cls, x, y, w, h] of bars)
        d.set(
            cls,
            `${d.get(cls) ?? ""}M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`
        );
    return [...d].map(([cls, path]) => svg("path", { class: cls, d: path }));
}

// A centred message in place of a chart.
export function empty(root: SVGSVGElement, H: number, message: string): SVGSVGElement {
    root.append(svg("text", { class: "none", x: W / 2, y: H / 2 + 4, "text-anchor": "middle" }, message));
    return root;
}

// The hover readout's date for a chart's bars: with the time when the bars are intraday.
export const barDate = (pts: Point[], timeZone: string | undefined): ((unix: number) => string) =>
    chartDate(timeZone, isIntraday(pts.map((p) => p.t)));

// The bar under the pointer: a dashed rule from top to bottom, a dot at each [css class, y] (none where y is null),
// and [css class, text] pieces in the top-right corner (the legend has the top-left), with an optional note under
// them. It follows HOVER events (see linkHover), so charts on one time axis move together; the listener lives on the
// chart element, so it goes when a redraw replaces it.
export function hoverReadout(
    root: SVGSVGElement,
    n: number,
    x: (i: number) => number,
    top: number,
    bottom: number,
    read: (i: number) => Reading
): void {
    const rule = svg("line", { class: "hover-rule", y1: top, y2: bottom });
    const dots = svg("g", {});
    const text = svg("text", { class: "legend hover-label", x: W - RIGHT, y: LEGEND_Y, "text-anchor": "end" });
    const note = svg("text", { class: "legend hover-note", x: W - RIGHT - 4, y: top + LEGEND_Y, "text-anchor": "end" });
    const group = svg("g", { visibility: "hidden" }, rule, dots, text, note);
    root.append(group);

    let shown = -1; // the bar on show, so a move within it costs nothing
    const show = (sx: number) => {
        const i = clamp(Math.round(invLerp(LEFT, W - RIGHT, sx) * (n - 1)), 0, n - 1);
        if (i === shown) return;
        shown = i;
        const px = x(i);
        const r = read(i);
        rule.setAttribute("x1", String(px));
        rule.setAttribute("x2", String(px));
        dots.replaceChildren(
            ...r.dots.flatMap(([cls, cy]) =>
                cy == null ? [] : [svg("circle", { class: `hover-dot ${cls}`, cx: px, cy, r: 4 })]
            )
        );
        text.replaceChildren(
            ...r.text.flatMap(([cls, t], k) => spaced(svg("tspan", { class: cls, dx: k ? 6 : 0 }, t), k))
        );
        note.textContent = r.note ?? "";
        group.setAttribute("visibility", "visible");
    };
    root.addEventListener(HOVER, (event) => {
        const sx = (event as CustomEvent<number | null>).detail;
        if (sx != null) return show(sx);
        group.setAttribute("visibility", "hidden");
        shown = -1;
    });
}

// Passes the pointer over `box` to every chart in it: they share W, LEFT and RIGHT and the box's width, so one x is
// the same bar in each, measured once per move rather than by every chart. Charts that replace them (a redraw, a
// refresh) get the last position, so the readout stays put. Call once per box.
export function linkHover(box: HTMLElement): void {
    let last: number | null = null;
    const send = (sx: number | null) => {
        last = sx;
        for (const chart of box.children) chart.dispatchEvent(new CustomEvent(HOVER, { detail: sx }));
    };
    const at = (event: PointerEvent) => {
        const r = box.firstElementChild?.getBoundingClientRect();
        if (r?.width) send(((event.clientX - r.left) / r.width) * W); // the viewBox keeps the aspect, so x scales alone
    };
    box.addEventListener("pointermove", at);
    box.addEventListener("pointerdown", at);
    box.addEventListener("pointerleave", () => send(null));
    new MutationObserver(() => last != null && send(last)).observe(box, { childList: true });
}
