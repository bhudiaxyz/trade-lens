// Technical indicators over a run of closes (oldest first, no gaps). Each returns one value per input, null until
// it has enough history; an indicator over a short range is blank at the start, as on any charting site.

// The usual settings, as charting sites default them; the chart labels are built from these.
export const PERIODS = {
    smaFast: 20,
    smaSlow: 50,
    rsi: 14,
    macd: { fast: 12, slow: 26, signal: 9 },
    bollinger: { n: 20, k: 2 },
    volatility: 20,
    atr: 14,
    smaLong: 200, // the long-term trend: a list's breadth, the panel's summary, the 1Y chart
    breakout: 20, // a close beyond the highest or lowest of this many bars before
} as const;

export const RSI_BANDS = [30, 70] as const; // oversold, overbought

export const DAY_S = 86_400; // seconds in a day

const TRADING_DAYS = 252;

const INTRADAY_GAP = 0.9; // bars closer than this many days, on average, are intraday (daily bars skip weekends)

const PIVOT_BARS = 5; // a swing high or low is beyond this many bars either side of it

const LEVEL_BAND = 0.015; // swings within this share of each other's price make one level

const LEVEL_TOUCHES = 2; // the fewest swings that make a level

export type Line = (number | null)[];

function stdev(values: number[], mean: number, divisor = values.length): number {
    return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / divisor);
}

// Whether bars are shorter than a day: by their average spacing, so a gap (a weekend, a holiday) doesn't decide it.
export function isIntraday(times: number[]): boolean {
    return times.length > 1 && (times[times.length - 1] - times[0]) / (times.length - 1) < DAY_S * INTRADAY_GAP;
}

// Bars per year, for annualising volatility: intraday bars by how many fall in a trading day, longer bars by the
// span they cover.
export function barsPerYear(times: number[]): number {
    if (times.length < 2) return TRADING_DAYS;
    if (isIntraday(times)) {
        const days = new Set(times.map((t) => Math.floor(t / DAY_S))).size;
        return (times.length / days) * TRADING_DAYS;
    }
    return (times.length - 1) / ((times[times.length - 1] - times[0]) / (365.25 * DAY_S));
}

export function sma(closes: number[], n: number): Line {
    let sum = 0;
    return closes.map((c, i) => {
        sum += c - (i >= n ? closes[i - n] : 0);
        return i >= n - 1 ? sum / n : null;
    });
}

// Seeded with the first n-bar simple average; nulls in `values` (another indicator's warm-up) are skipped.
export function ema(values: Line, n: number): Line {
    const k = 2 / (n + 1);
    let prev: number | null = null;
    let seen = 0;
    let seed = 0;
    return values.map((v) => {
        if (v == null) return null;
        if (prev == null) {
            seed += v;
            if (++seen < n) return null;
            prev = seed / n;
            return prev;
        }
        prev = v * k + prev * (1 - k);
        return prev;
    });
}

// Wilder's RSI, 0 to 100.
export function rsi(closes: number[], n: number = PERIODS.rsi): Line {
    let gain = 0;
    let loss = 0;
    return closes.map((c, i) => {
        if (i === 0) return null;
        const d = c - closes[i - 1];
        const g = Math.max(d, 0);
        const l = Math.max(-d, 0);
        if (i <= n) {
            gain += g / n;
            loss += l / n;
            if (i < n) return null;
        } else {
            gain = (gain * (n - 1) + g) / n;
            loss = (loss * (n - 1) + l) / n;
        }
        return loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    });
}

export function macd(
    closes: number[],
    { fast, slow, signal }: { fast: number; slow: number; signal: number } = PERIODS.macd
): { macd: Line; signal: Line; hist: Line } {
    const f = ema(closes, fast);
    const s = ema(closes, slow);
    const line = f.map((v, i) => (v == null || s[i] == null ? null : v - (s[i] as number)));
    const sig = ema(line, signal);
    return {
        macd: line,
        signal: sig,
        hist: line.map((v, i) => (v == null || sig[i] == null ? null : v - (sig[i] as number))),
    };
}

// Middle band is the n-bar average; the others are k population standard deviations either side.
export function bollinger(
    closes: number[],
    { n, k }: { n: number; k: number } = PERIODS.bollinger
): { mid: Line; upper: Line; lower: Line } {
    const mid = sma(closes, n);
    const sd = mid.map((m, i) => (m == null ? null : stdev(closes.slice(i - n + 1, i + 1), m)));
    return {
        mid,
        upper: mid.map((m, i) => (m == null ? null : m + k * (sd[i] as number))),
        lower: mid.map((m, i) => (m == null ? null : m - k * (sd[i] as number))),
    };
}

// Annualised historical volatility in percent: the n-bar standard deviation of log returns, scaled by the square
// root of bars per year.
export function volatility(closes: number[], perYear: number, n: number = PERIODS.volatility): Line {
    const r = closes.map((c, i) => (i === 0 || closes[i - 1] <= 0 || c <= 0 ? 0 : Math.log(c / closes[i - 1])));
    return closes.map((_, i) => {
        if (i < n) return null;
        const w = r.slice(i - n + 1, i + 1);
        return stdev(w, w.reduce((a, b) => a + b, 0) / n, n - 1) * Math.sqrt(perYear) * 100;
    });
}

// Another instrument's closes on these bars, scaled to start at the first close they share: on one axis, the gap
// between the two lines is the relative performance. Each bar takes the other's latest close at or before it; daily
// and longer bars match by UTC day, as markets open at different hours. `base` is the first shared bar.
export function rebase(
    times: number[],
    closes: number[],
    otherTimes: number[],
    otherCloses: number[]
): { line: Line; base: number } {
    const at = isIntraday(times) ? (t: number) => t : (t: number) => Math.floor(t / DAY_S);
    let j = -1;
    const raw = times.map((t) => {
        while (j + 1 < otherTimes.length && at(otherTimes[j + 1]) <= at(t)) j++;
        return j >= 0 ? otherCloses[j] : null;
    });
    const base = raw.findIndex((v) => v != null);
    const from = base >= 0 ? raw[base] : null;
    const line = raw.map((v) => (v == null || from == null ? null : (closes[base] * v) / from));
    return { line, base: Math.max(0, base) };
}

// Wilder's average true range: the n-bar average of each bar's whole range, counting a gap from the close before.
export function atr(highs: number[], lows: number[], closes: number[], n: number = PERIODS.atr): Line {
    let avg = 0;
    return closes.map((_, i) => {
        const range =
            i === 0 ? highs[0] - lows[0] : Math.max(highs[i], closes[i - 1]) - Math.min(lows[i], closes[i - 1]);
        if (i < n) {
            avg += range / n;
            return i === n - 1 ? avg : null;
        }
        avg = (avg * (n - 1) + range) / n;
        return avg;
    });
}

// Support and resistance: prices where swing highs and lows cluster (within LEVEL_BAND of the cluster's average), at
// least LEVEL_TOUCHES of them, the most touched first; at most `count`.
export function levels(highs: number[], lows: number[], count: number): { price: number; touches: number }[] {
    const swings: number[] = [];
    for (let i = PIVOT_BARS; i < highs.length - PIVOT_BARS; i++) {
        const around = (a: number[]) => a.slice(i - PIVOT_BARS, i + PIVOT_BARS + 1);
        if (highs[i] === Math.max(...around(highs))) swings.push(highs[i]);
        if (lows[i] === Math.min(...around(lows))) swings.push(lows[i]);
    }
    const clusters: { sum: number; touches: number }[] = [];
    for (const p of swings.sort((a, b) => a - b)) {
        const last = clusters[clusters.length - 1];
        if (last && p <= (last.sum / last.touches) * (1 + LEVEL_BAND)) {
            last.sum += p;
            last.touches++;
        } else clusters.push({ sum: p, touches: 1 });
    }
    return clusters
        .filter((c) => c.touches >= LEVEL_TOUCHES)
        .sort((a, b) => b.touches - a.touches)
        .slice(0, count)
        .map((c) => ({ price: c.sum / c.touches, touches: c.touches }));
}

// How far each close is below the highest close so far, in percent (0 at a new high, -25 a quarter down).
export function drawdown(closes: number[]): Line {
    let peak = -Infinity;
    return closes.map((c) => {
        peak = Math.max(peak, c);
        return peak > 0 ? (c / peak - 1) * 100 : null;
    });
}

// The volume-weighted average price so far, from each bar's typical price ((high + low + close) / 3); for one day's
// intraday bars, where it's the usual reference. null until there's been volume.
export function vwap(highs: number[], lows: number[], closes: number[], volumes: number[]): Line {
    let pv = 0;
    let vol = 0;
    return closes.map((c, i) => {
        pv += ((highs[i] + lows[i] + c) / 3) * volumes[i];
        vol += volumes[i];
        return vol > 0 ? pv / vol : null;
    });
}

// The highest (`dir` 1) or lowest (-1) close of the n bars before each, null until there are n.
export function priorExtreme(closes: number[], n: number, dir: 1 | -1): Line {
    return closes.map((_, i) => (i < n ? null : (dir > 0 ? Math.max : Math.min)(...closes.slice(i - n, i))));
}
