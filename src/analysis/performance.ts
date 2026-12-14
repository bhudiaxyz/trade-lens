// Performance over daily bars (oldest first): the move over calendar periods, how closely two instruments' daily
// moves follow each other (and by how much), the return for the risk taken, what followed past signals, and the
// average move by calendar month.
// Plain maths, no DOM.

import { DAY_S } from "./indicators";
import type { Signal, SignalKind } from "./signals";

const EARLY_DAYS = 7; // bars may start this much after a period's start and still cover it (a 1y range is about a year)

const SHARED_MIN = 20; // the fewest shared days a correlation is worked out over

export const QUARTER_BARS = 63; // about three months of sessions: relative strength and correlation

export const YEAR_BARS = 252; // a year of sessions: beta

export const AHEAD_BARS = 20; // a signal's track record: the move this many bars after it

export type Period = "1w" | "1m" | "3m" | "ytd" | "1y";

export type Month = { month: number; mean: number; higher: number; n: number }; // month: 0 is January

export type Record = { kind: SignalKind; dir: Signal["dir"]; n: number; median: number; higher: number }; // higher: share

export const PERIOD_LABELS: readonly [Period, string][] = [
    ["1w", "1W"],
    ["1m", "1M"],
    ["3m", "3M"],
    ["ytd", "YTD"],
    ["1y", "1Y"],
];

// The last moment before the period, in unix seconds; YTD's is the end of last year, so it starts on its last close.
function start(last: number, period: Period): number {
    const d = new Date(last * 1000);
    if (period === "1w") return last - 7 * DAY_S;
    if (period === "ytd") return Date.UTC(d.getUTCFullYear(), 0, 1) / 1000 - 1;
    if (period === "1y") d.setUTCFullYear(d.getUTCFullYear() - 1);
    else d.setUTCMonth(d.getUTCMonth() - (period === "1m" ? 1 : 3));
    return d.getTime() / 1000;
}

const median = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Two instruments' daily moves on the days both traded, matched by UTC day (markets open at different hours), the
// last `days` of them.
function pairedMoves(a: { t: number[]; c: number[] }, b: { t: number[]; c: number[] }, days: number): number[][] {
    const other = new Map(b.t.map((t, i) => [Math.floor(t / DAY_S), b.c[i]]));
    const pairs: [number, number][] = [];
    a.t.forEach((t, i) => {
        const v = other.get(Math.floor(t / DAY_S));
        if (v != null) pairs.push([a.c[i], v]);
    });
    return pairs
        .slice(1)
        .map(([x, y], i) => [x / pairs[i][0] - 1, y / pairs[i][1] - 1])
        .slice(-days);
}

// The move from the last close at or before the period's start to the latest, as a fraction (0.05 is +5%); null if
// the bars don't reach back that far.
export function periodReturn(times: number[], closes: number[], period: Period): number | null {
    const n = times.length;
    if (n < 2) return null;
    const from = start(times[n - 1], period);
    let i = -1;
    while (i + 1 < n && times[i + 1] <= from) i++;
    if (i < 0 && times[0] - from > EARLY_DAYS * DAY_S) return null;
    const base = closes[Math.max(0, i)];
    return base > 0 ? closes[n - 1] / base - 1 : null;
}

// Pearson correlation of two instruments' daily moves over their last `days` shared trading days: 1 moves together,
// 0 unrelated, -1 opposite. null if they share too few.
export function correlation(
    a: { t: number[]; c: number[] },
    b: { t: number[]; c: number[] },
    days: number
): number | null {
    const moves = pairedMoves(a, b, days);
    if (moves.length < SHARED_MIN) return null;
    const mean = (k: 0 | 1) => moves.reduce((s, m) => s + m[k], 0) / moves.length;
    const [mx, my] = [mean(0), mean(1)];
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (const [x, y] of moves) {
        sxy += (x - mx) * (y - my);
        sxx += (x - mx) ** 2;
        syy += (y - my) ** 2;
    }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

// For each kind and direction of signal, the move AHEAD_BARS after each one that far back: how many, the median
// move, and the share that ended higher. It describes these bars only; it isn't a forecast.
export function trackRecord(found: Signal[], closes: number[], ahead: number = AHEAD_BARS): Record[] {
    const groups = new Map<string, { kind: SignalKind; dir: Signal["dir"]; moves: number[] }>();
    for (const s of found) {
        if (s.i + ahead >= closes.length || closes[s.i] <= 0) continue;
        const key = `${s.kind} ${s.dir}`;
        const g = groups.get(key) ?? { kind: s.kind, dir: s.dir, moves: [] };
        g.moves.push(closes[s.i + ahead] / closes[s.i] - 1);
        groups.set(key, g);
    }
    return [...groups.values()]
        .map((g) => ({
            kind: g.kind,
            dir: g.dir,
            n: g.moves.length,
            median: median(g.moves),
            higher: g.moves.filter((m) => m > 0).length / g.moves.length,
        }))
        .sort((a, b) => b.n - a.n);
}

// Beta: how much `a` has moved for each 1% move of `b` (its benchmark), over their last `days` shared days; 1 moves
// with the market, 2 twice as far, 0.5 half. null if they share too few.
export function beta(a: { t: number[]; c: number[] }, b: { t: number[]; c: number[] }, days: number): number | null {
    const moves = pairedMoves(a, b, days);
    if (moves.length < SHARED_MIN) return null;
    const mean = (k: 0 | 1) => moves.reduce((s, m) => s + m[k], 0) / moves.length;
    const [ma, mb] = [mean(0), mean(1)];
    let cov = 0;
    let vb = 0;
    for (const [x, y] of moves) {
        cov += (x - ma) * (y - mb);
        vb += (y - mb) ** 2;
    }
    return vb ? cov / vb : null;
}

// The Sharpe ratio of the last `days` daily moves: their average over their standard deviation, annualised by
// √YEAR_BARS. It leaves out the risk-free rate, so it reads a little high when rates are. null with too few moves.
export function sharpe(closes: number[], days: number = YEAR_BARS): number | null {
    const moves = closes.slice(-days - 1).flatMap((c, i, a) => (i && a[i - 1] > 0 ? [c / a[i - 1] - 1] : []));
    if (moves.length < SHARED_MIN) return null;
    const mean = moves.reduce((a, m) => a + m, 0) / moves.length;
    const sd = Math.sqrt(moves.reduce((a, m) => a + (m - mean) ** 2, 0) / (moves.length - 1));
    return sd ? (mean / sd) * Math.sqrt(YEAR_BARS) : null;
}

// From monthly bars: each calendar month's average move, the share of years it ended higher, and how many years.
// The last bar is left out, as it's the month so far.
export function seasonality(times: number[], closes: number[]): Month[] {
    const byMonth: number[][] = Array.from({ length: 12 }, () => []);
    for (let i = 1; i < closes.length - 1; i++)
        if (closes[i - 1] > 0) byMonth[new Date(times[i] * 1000).getUTCMonth()].push(closes[i] / closes[i - 1] - 1);
    return byMonth.map((moves, month) => ({
        month,
        n: moves.length,
        mean: moves.length ? moves.reduce((a, b) => a + b, 0) / moves.length : 0,
        higher: moves.length ? moves.filter((m) => m > 0).length / moves.length : 0,
    }));
}
