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
    adx: 14,
    supertrend: { n: 10, k: 3 }, // ATR bars, ATR multiple
    sar: { step: 0.02, max: 0.2 }, // the acceleration factor's step and cap
    stochastic: { n: 14, d: 3 },
    roc: 12,
    williams: 14,
    cci: 20,
    keltner: { n: 20, atr: 10, k: 2 }, // EMA bars, ATR bars, ATR multiple
    donchian: 20,
    mfi: 14,
    cmf: 20,
} as const;

export const RSI_BANDS = [30, 70] as const; // oversold, overbought

export const STOCHASTIC_BANDS = [20, 80] as const; // oversold, overbought, for the stochastic and MFI

export const WILLIAMS_BANDS = [-80, -20] as const;

export const CCI_BANDS = [-100, 100] as const;

export const ADX_TREND = 25; // ADX above this is usually read as a trending market

const CCI_SCALE = 0.015; // Lambert's constant, so most values fall within ±100

export const DAY_S = 86_400; // seconds in a day

export const YEAR_BARS = 252; // a year of sessions: annualising, beta, the summary's year

const INTRADAY_GAP = 0.9; // bars closer than this many days, on average, are intraday (daily bars skip weekends)

const PIVOT_BARS = 5; // a swing high or low is beyond this many bars either side of it

const LEVEL_BAND = 0.015; // swings within this share of each other's price make one level

const LEVEL_TOUCHES = 2; // the fewest swings that make a level

export type Line = (number | null)[];

function stdev(values: number[], mean: number, divisor = values.length): number {
    return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / divisor);
}

// The highest high and lowest low of the n bars up to and including each, null until there are n.
function rangeOf(highs: number[], lows: number[], n: number): { hi: Line; lo: Line } {
    const at = (a: number[], i: number, f: (...v: number[]) => number) =>
        i < n - 1 ? null : f(...a.slice(i - n + 1, i + 1));
    return { hi: highs.map((_, i) => at(highs, i, Math.max)), lo: lows.map((_, i) => at(lows, i, Math.min)) };
}

// Exponential smoothing with weight `k` on each new value, seeded with the first n values' simple average; nulls
// (another indicator's warm-up) are skipped. An EMA weights by 2 / (n + 1), Wilder's average by 1 / n.
function smooth(values: Line, n: number, k: number): Line {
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

// Wilder's average, as RSI, ATR and ADX use it: (prev × (n - 1) + v) / n.
const wilder = (values: Line, n: number): Line => smooth(values, n, 1 / n);

// Each bar's true range: high to low, stretched to the close before when it gapped.
function trueRange(highs: number[], lows: number[], closes: number[]): number[] {
    return closes.map((_, i) =>
        i === 0 ? highs[0] - lows[0] : Math.max(highs[i], closes[i - 1]) - Math.min(lows[i], closes[i - 1])
    );
}

// Each bar's typical price, (high + low + close) / 3.
function typical(highs: number[], lows: number[], closes: number[]): number[] {
    return closes.map((c, i) => (highs[i] + lows[i] + c) / 3);
}

// Each bar's money flow multiplier: where the close sits in the bar's range, from -1 at the low to 1 at the high.
function flowMultiplier(h: number, l: number, c: number): number {
    return h > l ? (c - l - (h - c)) / (h - l) : 0;
}

// Whether bars are shorter than a day: by their average spacing, so a gap (a weekend, a holiday) doesn't decide it.
export function isIntraday(times: number[]): boolean {
    return times.length > 1 && (times[times.length - 1] - times[0]) / (times.length - 1) < DAY_S * INTRADAY_GAP;
}

// Bars per year, for annualising volatility: intraday bars by how many fall in a trading day, longer bars by the
// span they cover.
export function barsPerYear(times: number[]): number {
    if (times.length < 2) return YEAR_BARS;
    if (isIntraday(times)) {
        const days = new Set(times.map((t) => Math.floor(t / DAY_S))).size;
        return (times.length / days) * YEAR_BARS;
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
    return smooth(values, n, 2 / (n + 1));
}

// Wilder's RSI, 0 to 100: the average gain over the average gain and loss.
export function rsi(closes: number[], n: number = PERIODS.rsi): Line {
    const move = (sign: 1 | -1) => closes.map((c, i) => (i === 0 ? null : Math.max(sign * (c - closes[i - 1]), 0)));
    const [gain, loss] = [wilder(move(1), n), wilder(move(-1), n)];
    return gain.map((g, i) => {
        const l = loss[i];
        return g == null || l == null ? null : l === 0 ? 100 : 100 - 100 / (1 + g / l);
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

// The bands' width over their middle, bar by bar: how a squeeze is measured.
export function bandWidth(bands: { mid: Line; upper: Line; lower: Line }): Line {
    return bands.mid.map((m, i) => (m ? ((bands.upper[i] as number) - (bands.lower[i] as number)) / m : null));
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
    return wilder(trueRange(highs, lows, closes), n);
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
    const tp = typical(highs, lows, closes);
    let pv = 0;
    let vol = 0;
    return tp.map((t, i) => {
        pv += t * volumes[i];
        vol += volumes[i];
        return vol > 0 ? pv / vol : null;
    });
}

// The highest (`dir` 1) or lowest (-1) close of the n bars before each, null until there are n.
export function priorExtreme(closes: number[], n: number, dir: 1 | -1): Line {
    const { hi, lo } = rangeOf(closes, closes, n);
    const upTo = dir > 0 ? hi : lo;
    return closes.map((_, i) => (i < n ? null : upTo[i - 1]));
}

// Welles Wilder's directional movement: +DI and -DI (how much of the true range was up or down moves) and ADX, the
// smoothed spread between them: how strong the trend is, whichever way.
export function adx(
    highs: number[],
    lows: number[],
    closes: number[],
    n: number = PERIODS.adx
): { adx: Line; plus: Line; minus: Line } {
    // Each bar's up move and down move; only the larger counts, and only if it's a move beyond the bar before.
    const up = highs.map((h, i) => (i === 0 ? 0 : h - highs[i - 1]));
    const down = lows.map((l, i) => (i === 0 ? 0 : lows[i - 1] - l));
    const from1 = (v: number[]): Line => v.map((x, i) => (i === 0 ? null : x)); // the first bar has no move
    const tr = wilder(from1(trueRange(highs, lows, closes)), n);
    const plusDm = wilder(from1(up.map((u, i) => (u > down[i] && u > 0 ? u : 0))), n);
    const minusDm = wilder(from1(down.map((d, i) => (d > up[i] && d > 0 ? d : 0))), n);
    const di = (dm: Line) => tr.map((t, i) => (t == null || !t ? null : (100 * (dm[i] as number)) / t));
    const [plus, minus] = [di(plusDm), di(minusDm)];
    const dx = plus.map((p, i) => {
        const m = minus[i];
        return p == null || m == null ? null : p + m ? (100 * Math.abs(p - m)) / (p + m) : 0;
    });
    const line = wilder(dx, n);
    return { adx: line, plus, minus };
}

// Supertrend: a line k ATRs below the bar's midpoint in an uptrend (above it in a downtrend) that only moves with
// the trend, and flips side when a close crosses it. `dir` is 1 up, -1 down.
export function supertrend(
    highs: number[],
    lows: number[],
    closes: number[],
    { n, k }: { n: number; k: number } = PERIODS.supertrend
): { line: Line; dir: (1 | -1 | null)[] } {
    const a = atr(highs, lows, closes, n);
    const line: Line = [];
    const dir: (1 | -1 | null)[] = [];
    let [upper, lower, trend] = [0, 0, 1 as 1 | -1];
    closes.forEach((c, i) => {
        const r = a[i];
        if (r == null) return void (line.push(null), dir.push(null));
        const mid = (highs[i] + lows[i]) / 2;
        const [u, l] = [mid + k * r, mid - k * r];
        const first = line.length === 0 || line[i - 1] == null;
        upper = first || u < upper || closes[i - 1] > upper ? u : upper;
        lower = first || l > lower || closes[i - 1] < lower ? l : lower;
        if (!first) trend = trend === 1 ? (c < lower ? -1 : 1) : c > upper ? 1 : -1;
        line.push(trend === 1 ? lower : upper);
        dir.push(trend);
    });
    return { line, dir };
}

// Wilder's parabolic SAR: a stop that trails the price, speeding up (by `step`, to `max`) each time the trend makes
// a new extreme, and flipping to the other side when the price reaches it.
export function parabolicSar(
    highs: number[],
    lows: number[],
    { step, max }: { step: number; max: number } = PERIODS.sar
): Line {
    if (highs.length < 2) return highs.map(() => null);
    let up = highs[1] >= highs[0];
    let sar = up ? lows[0] : highs[0];
    let ep = up ? highs[1] : lows[1];
    let af = step;
    const out: Line = [null, sar];
    for (let i = 2; i < highs.length; i++) {
        sar = sar + af * (ep - sar);
        // It may not move inside the two bars before.
        sar = up ? Math.min(sar, lows[i - 1], lows[i - 2]) : Math.max(sar, highs[i - 1], highs[i - 2]);
        if (up ? lows[i] < sar : highs[i] > sar) {
            [up, sar, ep, af] = [!up, ep, up ? lows[i] : highs[i], step];
        } else if (up ? highs[i] > ep : lows[i] < ep) {
            ep = up ? highs[i] : lows[i];
            af = Math.min(max, af + step);
        }
        out.push(sar);
    }
    return out;
}

// The stochastic oscillator: where the close sits in the n-bar range, 0 to 100 (%K), and its d-bar average (%D).
export function stochastic(
    highs: number[],
    lows: number[],
    closes: number[],
    { n, d }: { n: number; d: number } = PERIODS.stochastic
): { k: Line; d: Line } {
    const { hi, lo } = rangeOf(highs, lows, n);
    const k = closes.map((c, i) => {
        const [h, l] = [hi[i], lo[i]];
        return h == null || l == null ? null : h > l ? ((c - l) / (h - l)) * 100 : 50;
    });
    const start = k.findIndex((v) => v != null);
    const avg = start < 0 ? [] : sma(k.slice(start) as number[], d);
    return { k, d: k.map((_, i) => (start < 0 || i < start ? null : avg[i - start])) };
}

// Rate of change: the percent move over the last n bars.
export function roc(closes: number[], n: number = PERIODS.roc): Line {
    return closes.map((c, i) => (i < n || !closes[i - n] ? null : (c / closes[i - n] - 1) * 100));
}

// Williams %R: where the close sits below the n-bar high, 0 at the high to -100 at the low.
export function williamsR(highs: number[], lows: number[], closes: number[], n: number = PERIODS.williams): Line {
    const { hi, lo } = rangeOf(highs, lows, n);
    return closes.map((c, i) => {
        const [h, l] = [hi[i], lo[i]];
        return h == null || l == null ? null : h > l ? ((h - c) / (h - l)) * -100 : -50;
    });
}

// The commodity channel index: the typical price's distance from its n-bar average, over CCI_SCALE times its mean
// absolute deviation.
export function cci(highs: number[], lows: number[], closes: number[], n: number = PERIODS.cci): Line {
    const tp = typical(highs, lows, closes);
    const avg = sma(tp, n);
    return tp.map((v, i) => {
        const m = avg[i];
        if (m == null) return null;
        const dev = tp.slice(i - n + 1, i + 1).reduce((a, t) => a + Math.abs(t - m), 0) / n;
        return dev ? (v - m) / (CCI_SCALE * dev) : 0;
    });
}

// Keltner channels: an EMA of closes with bands k ATRs either side.
export function keltner(
    highs: number[],
    lows: number[],
    closes: number[],
    { n, atr: atrN, k }: { n: number; atr: number; k: number } = PERIODS.keltner
): { mid: Line; upper: Line; lower: Line } {
    const mid = ema(closes, n);
    const a = atr(highs, lows, closes, atrN);
    const side = (s: 1 | -1) => mid.map((m, i) => (m == null || a[i] == null ? null : m + s * k * (a[i] as number)));
    return { mid, upper: side(1), lower: side(-1) };
}

// Donchian channels: the highest high and lowest low of the last n bars.
export function donchian(highs: number[], lows: number[], n: number = PERIODS.donchian): { upper: Line; lower: Line } {
    const { hi, lo } = rangeOf(highs, lows, n);
    return { upper: hi, lower: lo };
}

// On-balance volume: a running total that adds a bar's volume when it closed up and takes it off when it closed down.
export function obv(closes: number[], volumes: number[]): Line {
    let total = 0;
    return closes.map((c, i) => {
        if (i > 0) total += c > closes[i - 1] ? volumes[i] : c < closes[i - 1] ? -volumes[i] : 0;
        return total;
    });
}

// The money flow index: RSI's sum of up and down moves, weighted by volume on the typical price, 0 to 100.
export function mfi(
    highs: number[],
    lows: number[],
    closes: number[],
    volumes: number[],
    n: number = PERIODS.mfi
): Line {
    const tp = typical(highs, lows, closes);
    return tp.map((_, i) => {
        if (i < n) return null;
        let [pos, neg] = [0, 0];
        for (let j = i - n + 1; j <= i; j++) {
            const flow = tp[j] * volumes[j];
            if (tp[j] > tp[j - 1]) pos += flow;
            else if (tp[j] < tp[j - 1]) neg += flow;
        }
        return neg === 0 ? (pos === 0 ? 50 : 100) : 100 - 100 / (1 + pos / neg);
    });
}

// Chaikin money flow: the n-bar sum of volume weighted by where each close sits in its range, over the volume; -1
// (every close at the low) to 1 (every close at the high).
export function cmf(
    highs: number[],
    lows: number[],
    closes: number[],
    volumes: number[],
    n: number = PERIODS.cmf
): Line {
    const flow = closes.map((c, i) => flowMultiplier(highs[i], lows[i], c) * volumes[i]);
    return closes.map((_, i) => {
        if (i < n - 1) return null;
        let [f, v] = [0, 0];
        for (let j = i - n + 1; j <= i; j++) [f, v] = [f + flow[j], v + volumes[j]];
        return v ? f / v : null;
    });
}

// The accumulation/distribution line: a running total of each bar's volume weighted the same way as Chaikin's.
export function accumulation(highs: number[], lows: number[], closes: number[], volumes: number[]): Line {
    let total = 0;
    return closes.map((c, i) => (total += flowMultiplier(highs[i], lows[i], c) * volumes[i]));
}

// Classic floor-trader pivots from the last full session before the latest bar's (sessions by UTC day, as rebase()
// matches them): the pivot P = (high + low + close) / 3, resistance R1 = 2P − low, support S1 = 2P − high. null
// without an earlier session on the chart.
export function pivots(
    times: number[],
    highs: number[],
    lows: number[],
    closes: number[]
): { p: number; r1: number; s1: number } | null {
    const day = (i: number) => Math.floor(times[i] / DAY_S);
    let end = times.length - 1;
    while (end >= 0 && day(end) === day(times.length - 1)) end--;
    if (end < 0) return null;
    let start = end;
    while (start > 0 && day(start - 1) === day(end)) start--;
    const h = Math.max(...highs.slice(start, end + 1));
    const l = Math.min(...lows.slice(start, end + 1));
    const p = (h + l + closes[end]) / 3;
    return { p, r1: 2 * p - l, s1: 2 * p - h };
}

// Heikin-Ashi bars: each close the bar's average price, each open halfway along the bar before's body, and the high
// and low stretched to cover both; smoother than the real bars, so runs of one colour read as a trend.
export function heikinAshi(
    opens: number[],
    highs: number[],
    lows: number[],
    closes: number[]
): { o: number[]; h: number[]; l: number[]; c: number[] } {
    const o: number[] = [];
    const c = closes.map((close, i) => (opens[i] + highs[i] + lows[i] + close) / 4);
    c.forEach((_, i) => o.push(i ? (o[i - 1] + c[i - 1]) / 2 : (opens[0] + closes[0]) / 2));
    return {
        o,
        h: highs.map((v, i) => Math.max(v, o[i], c[i])),
        l: lows.map((v, i) => Math.min(v, o[i], c[i])),
        c,
    };
}
