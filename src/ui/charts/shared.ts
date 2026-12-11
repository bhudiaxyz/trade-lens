// Pieces shared by the SVG charts. Colour comes from CSS classes (.up, .down, .flat, .study-a, ...), so the charts
// follow the theme.

import type { Range, Series } from "../../data/market";
import type { Line } from "../../analysis/indicators";
import { svg } from "../dom";
import type { Direction } from "../format";

// The price chart and the panes under it share a width and side margins, so their time axes line up.
export const W = 800;
export const LEFT = 58; // room for price labels
export const RIGHT = 12;
export const BAR_FILL = 0.7; // a volume or histogram bar's share of its slot

export type Point = { t: number; c: number; v: number };

// The points with a close, in order; providers leave gaps (null) for bars with no trade.
export function points(series: Series): Point[] {
    const out: Point[] = [];
    series.t.forEach((t, i) => {
        const c = series.c[i];
        if (c != null) out.push({ t, c, v: series.v[i] ?? 0 });
    });
    return out;
}

// x for the i-th of n points across the plot.
export const xAxis =
    (n: number) =>
    (i: number): number =>
        LEFT + (i / Math.max(1, n - 1)) * (W - LEFT - RIGHT);

export const barWidth = (n: number): number => Math.max(1, ((W - LEFT - RIGHT) / n) * BAR_FILL);

let ids = 0; // gradient ids must be unique per document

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

export function timeLabel(unix: number, range: Range, timeZone: string | undefined): string {
    const o: Intl.DateTimeFormatOptions =
        range === "1d"
            ? { hour: "2-digit", minute: "2-digit" }
            : range === "5d"
              ? { weekday: "short" }
              : range === "1mo" || range === "6mo" || range === "ytd"
                ? { day: "numeric", month: "short" }
                : range === "1y"
                  ? { month: "short" }
                  : { year: "numeric" };
    return new Date(unix * 1000).toLocaleString(undefined, { ...o, timeZone });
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
    const text = svg("text", { class: "legend", x: LEFT + 6, y: 14 });
    items.forEach(([cls, label], i) => text.append(svg("tspan", { class: cls, dx: i ? 14 : 0 }, label)));
    root.append(text);
}

// A centred message in place of a chart.
export function empty(root: SVGSVGElement, H: number, message: string): SVGSVGElement {
    root.append(svg("text", { class: "none", x: W / 2, y: H / 2 + 4, "text-anchor": "middle" }, message));
    return root;
}
