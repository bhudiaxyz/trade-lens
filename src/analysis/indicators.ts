// Technical indicators over a run of closes (oldest first, no gaps). Each returns one value per input, null until
// it has enough history; an indicator over a short range is blank at the start, as on any charting site.

export type Line = (number | null)[];

// The usual settings, as charting sites default them; the chart labels are built from these.
export const PERIODS = {
    smaFast: 20,
    smaSlow: 50,
    rsi: 14,
    macd: { fast: 12, slow: 26, signal: 9 },
    bollinger: { n: 20, k: 2 },
    volatility: 20,
} as const;
export const RSI_BANDS = [30, 70] as const; // oversold, overbought

const TRADING_DAYS = 252;
const DAY = 86_400; // seconds

// Bars per year, for annualising volatility: intraday bars by how many fall in a trading day, longer bars by the
// span they cover.
export function barsPerYear(times: number[]): number {
    if (times.length < 2) return TRADING_DAYS;
    const span = times[times.length - 1] - times[0];
    if (span / (times.length - 1) < DAY * 0.9) {
        const days = new Set(times.map((t) => Math.floor(t / DAY))).size;
        return (times.length / days) * TRADING_DAYS;
    }
    return (times.length - 1) / (span / (365.25 * DAY));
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

function stdev(values: number[], mean: number, divisor = values.length): number {
    return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / divisor);
}
