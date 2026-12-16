// What the lists, the screener and the instrument panel read from a year of daily bars: the range they fetch, the
// signals in the last few sessions, relative strength against a benchmark, and each list row's figures.

import type { Priced, Quote, Range } from "../data/market";
import { type Point, points, seriesSignals } from "./bars";
import { atr, isIntraday, rebase } from "./indicators";
import { type Period, PERIOD_LABELS, periodReturn, QUARTER_BARS } from "./performance";
import { type Signal, VOLUME_AVERAGE } from "./signals";

// Daily bars over a year: enough for SMA 200 (breadth), returns back to 1Y, and every signal's warm-up.
export const DAILY_RANGE: Range = "1y";

export const RECENT_BARS = 5; // a week of sessions: the tags' and the screener's window

export const STOP_ATR = 2; // a stop this many average true ranges under the price, a common volatility stop

// A list row's figures from its daily bars; null where the bars can't give one.
export type DailyStats = {
    returns: Partial<Record<Period, number | null>>;
    rs: number | null; // relative strength over three months (strength())
    fromHigh: number | null; // the price against its 52-week high, as a fraction (-0.1 is 10% under it)
    relVol: number | null; // the latest bar's volume against its VOLUME_AVERAGE-bar average (2 is twice)
    atrPct: number | null; // the average true range as a share of the price
};

// The latest average true range, the same as a share of the close, and a stop STOP_ATR of them under the close.
export type Risk = { atr: number; share: number; stop: number };

// null without a close or enough bars (or highs and lows) for the ATR.
export function risk(pts: Point[]): Risk | null {
    const a = atr(
        pts.map((p) => p.h),
        pts.map((p) => p.l),
        pts.map((p) => p.c)
    ).at(-1);
    const close = pts.at(-1)?.c;
    return a == null || !close ? null : { atr: a, share: a / close, stop: close - STOP_ATR * a };
}

// Relative strength: the move over QUARTER_BARS against the benchmark's over the same days, as a fraction (0.05 is
// 5% ahead of it). The rows, the screener's leaders screen and the technical summary use it.
export function strength(pts: Point[], bench: Point[]): number | null {
    const run = pts.slice(-QUARTER_BARS - 1);
    const { line } = rebase(
        run.map((p) => p.t),
        run.map((p) => p.c),
        bench.map((p) => p.t),
        bench.map((p) => p.c)
    );
    const b = line[line.length - 1];
    return run.length > 1 && b ? run[run.length - 1].c / b - 1 : null;
}

// The daily bars and the signals in their last RECENT_BARS; none for intraday bars (from a function deployed before
// ranges were accepted), which aren't what the tags and the screener describe.
export function recentSignals(d: Priced | null): { pts: Point[]; recent: Signal[] } {
    const pts = d ? points(d.series) : [];
    if (pts.length < 2 || isIntraday(pts.map((p) => p.t))) return { pts: [], recent: [] };
    const all = d ? seriesSignals(d.series, pts) : [];
    return { pts, recent: all.filter((s) => s.i >= pts.length - RECENT_BARS) };
}

// A list row's figures: `bench` is the benchmark's daily points, or null for none (or the benchmark's own row), and
// `highs` whether the source sent highs and lows (the ATR needs them).
export function dailyStats(pts: Point[], q: Quote | undefined, highs: boolean, bench: Point[] | null): DailyStats {
    const times = pts.map((p) => p.t);
    const closes = pts.map((p) => p.c);
    const returns: DailyStats["returns"] = {};
    for (const [p] of PERIOD_LABELS) returns[p] = pts.length ? periodReturn(times, closes, p) : null;
    const before = pts.slice(-VOLUME_AVERAGE - 1, -1);
    const avgVol = before.reduce((a, p) => a + p.v, 0) / (before.length || 1);
    return {
        returns,
        rs: bench && bench.length > 1 && pts.length > 1 ? strength(pts, bench) : null,
        fromHigh: q?.price != null && q.fiftyTwoWeekHigh ? q.price / q.fiftyTwoWeekHigh - 1 : null,
        relVol: before.length === VOLUME_AVERAGE && avgVol > 0 ? pts[pts.length - 1].v / avgVol : null,
        atrPct: highs ? (risk(pts)?.share ?? null) : null,
    };
}
