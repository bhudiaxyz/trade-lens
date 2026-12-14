// A series' bars as the points every chart, list and summary works from, and the signals on them.

import type { Series } from "../data/market";
import { type Signal, signals } from "./signals";

export type Point = { t: number; c: number; v: number; o: number; h: number; l: number }; // o, h, l: c if unknown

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
