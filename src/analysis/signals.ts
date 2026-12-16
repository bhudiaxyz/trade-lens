// Signals: bars where an indicator crossed a level or another line, flipped or diverged, found over a run of closes
// and volumes (oldest first, no gaps), with gaps over opens, highs and lows where the source has them. They record
// what happened, with the way it went; they aren't predictions or advice.

import {
    ADX_TREND,
    adx,
    bandWidth,
    bollinger,
    type Line,
    macd,
    PERIODS,
    priorExtreme,
    rsi,
    RSI_BANDS,
    sma,
    STOCHASTIC_BANDS,
    stochastic,
    supertrend,
} from "./indicators";

export const VOLUME_SPIKE = 2; // volume at least this many times its trailing average

export const VOLUME_AVERAGE = 20; // bars in that average

export const GAP_MIN = 0.01; // an open at least this share beyond the bar before's high or low

const PIVOT = 3; // a swing high or low for divergence is beyond this many closes either side (so it's known 3 later)

const DIVERGENCE_SPAN = 60; // the swing before must be within this many bars

export const SQUEEZE_BARS = 126; // a squeeze: the Bollinger Bands at their narrowest in this many bars (six months)

const SQUEEZE_RELEASE = 2; // and it's over once they're this many times as wide as at their narrowest

export type SignalKind =
    | "ma"
    | "long"
    | "macd"
    | "zero"
    | "rsi"
    | "bollinger"
    | "breakout"
    | "supertrend"
    | "adx"
    | "stochastic"
    | "divergence"
    | "squeeze"
    | "volume"
    | "gap";

export type Signal = { i: number; kind: SignalKind; dir: "up" | "down"; ratio?: number }; // ratio: volume's multiple, a gap's size

// A watchlist row tag's code; the way the cross went is shown beside it.
export const SIGNAL_CODES: Record<SignalKind, string> = {
    ma: "MA",
    long: String(PERIODS.smaLong),
    macd: "MACD",
    zero: "MACD 0",
    rsi: "RSI",
    bollinger: "BB",
    breakout: "20D",
    supertrend: "ST",
    adx: "ADX",
    stochastic: "Stoch",
    divergence: "Div",
    squeeze: "Sqz",
    volume: "Vol",
    gap: "Gap",
};

// The kinds in the order the screener offers them, with their names.
export const SIGNAL_NAMES: readonly [SignalKind, string][] = [
    ["ma", "Moving averages"],
    ["long", `${PERIODS.smaLong}-bar average`],
    ["macd", "MACD"],
    ["zero", "MACD zero line"],
    ["rsi", "RSI"],
    ["bollinger", "Bollinger Bands"],
    ["breakout", `${PERIODS.breakout}-day breakouts`],
    ["supertrend", "Supertrend flips"],
    ["adx", "Trends starting (ADX)"],
    ["stochastic", "Stochastic turns"],
    ["divergence", "RSI divergence"],
    ["squeeze", "Bollinger squeeze"],
    ["volume", "Volume spikes"],
    ["gap", "Gaps"],
];

// Bars where a - b changes sign, with the way it went; a touch (0) doesn't count until it's left on the far side.
function crosses(a: Line, b: Line | number, kind: SignalKind, out: Signal[]): void {
    let side = 0;
    a.forEach((v, i) => {
        const w = typeof b === "number" ? b : b[i];
        if (v == null || w == null) return void (side = 0);
        const now = Math.sign(v - w);
        if (now && side && now !== side) out.push({ i, kind, dir: now > 0 ? "up" : "down" });
        if (now) side = now;
    });
}

// The crosses of `level` in one direction only.
function into(a: Line, level: Line | number, dir: Signal["dir"], kind: SignalKind): Signal[] {
    const all: Signal[] = [];
    crosses(a, level, kind, all);
    return all.filter((s) => s.dir === dir);
}

// Swing highs (`dir` 1) or lows (-1) of the closes, beyond PIVOT bars either side; RSI disagreeing with the price
// between one and the one before (a higher high on a lower RSI, a lower low on a higher RSI) is a divergence, dated
// when the swing is confirmed, PIVOT bars on, so a signal never uses bars after its own.
function divergences(closes: number[], r: Line, dir: 1 | -1, out: Signal[]): void {
    let prev = -1;
    for (let j = PIVOT; j < closes.length - PIVOT; j++) {
        const around = closes.slice(j - PIVOT, j + PIVOT + 1);
        if (closes[j] !== (dir > 0 ? Math.max : Math.min)(...around)) continue;
        const [now, before] = [r[j], prev >= 0 ? r[prev] : null];
        if (now != null && before != null && j - prev <= DIVERGENCE_SPAN) {
            const priceFurther = dir > 0 ? closes[j] > closes[prev] : closes[j] < closes[prev];
            const rsiShort = dir > 0 ? now < before : now > before;
            if (priceFurther && rsiShort) out.push({ i: j + PIVOT, kind: "divergence", dir: dir > 0 ? "down" : "up" });
        }
        prev = j;
    }
}

// `bars` gives opens, highs and lows for gaps; leave it out when the source has only closes (the high and low are
// then the close, for Supertrend, ADX and the stochastic).
export function signals(
    closes: number[],
    volumes: number[],
    bars?: { o: number[]; h: number[]; l: number[] }
): Signal[] {
    const out: Signal[] = [];
    crosses(sma(closes, PERIODS.smaFast), sma(closes, PERIODS.smaSlow), "ma", out);
    crosses(closes, sma(closes, PERIODS.smaLong), "long", out);
    const m = macd(closes);
    crosses(m.macd, m.signal, "macd", out);
    crosses(m.macd, 0, "zero", out);

    // RSI going into overbought or oversold, and closes going outside the Bollinger Bands; not coming back.
    const [low, high] = RSI_BANDS;
    const r = rsi(closes);
    const bands = bollinger(closes);
    out.push(...into(r, high, "up", "rsi"), ...into(r, low, "down", "rsi"));
    out.push(...into(closes, bands.upper, "up", "bollinger"), ...into(closes, bands.lower, "down", "bollinger"));

    // Supertrend changing side; the stochastic's %K crossing %D up while oversold, or down while overbought.
    const [h, l] = [bars?.h ?? closes, bars?.l ?? closes];
    const st = supertrend(h, l, closes).dir;
    st.forEach((d, i) => {
        const was = st[i - 1];
        if (d != null && was != null && d !== was) out.push({ i, kind: "supertrend", dir: d > 0 ? "up" : "down" });
    });
    const [stochLow, stochHigh] = STOCHASTIC_BANDS;
    const so = stochastic(h, l, closes);
    const turns: Signal[] = [];
    crosses(so.k, so.d, "stochastic", turns);
    out.push(
        ...turns.filter((s) => {
            const k = so.k[s.i] as number;
            return s.dir === "up" ? k < stochLow : k > stochHigh;
        })
    );

    // ADX rising through ADX_TREND: a trend starting, its way the side (+DI or −DI) that leads.
    const ax = adx(h, l, closes);
    for (const s of into(ax.adx, ADX_TREND, "up", "adx"))
        out.push({ ...s, dir: (ax.plus[s.i] as number) >= (ax.minus[s.i] as number) ? "up" : "down" });

    divergences(closes, r, 1, out);
    divergences(closes, r, -1, out);

    // A squeeze: the bands' width (over the middle) narrower than at any bar in the SQUEEZE_BARS before, once per
    // squeeze (it lasts until the width is SQUEEZE_RELEASE times its low); the way is the close against the middle.
    const width = bandWidth(bands);
    let narrowest: number | null = null; // the current squeeze's narrowest width, while one lasts
    width.forEach((w, i) => {
        if (w == null) return;
        if (narrowest != null) {
            narrowest = w > narrowest * SQUEEZE_RELEASE ? null : Math.min(narrowest, w);
            return;
        }
        if (squeezed(width, i)) {
            narrowest = w;
            out.push({ i, kind: "squeeze", dir: closes[i] >= (bands.mid[i] as number) ? "up" : "down" });
        }
    });

    // A close beyond the range of the bars before: the first of a run of new highs or lows, not each one.
    const n = PERIODS.breakout;
    out.push(
        ...into(closes, priorExtreme(closes, n, 1), "up", "breakout"),
        ...into(closes, priorExtreme(closes, n, -1), "down", "breakout")
    );

    let sum = 0;
    volumes.forEach((v, i) => {
        if (i >= VOLUME_AVERAGE) {
            const avg = sum / VOLUME_AVERAGE;
            if (avg > 0 && v >= VOLUME_SPIKE * avg)
                out.push({ i, kind: "volume", dir: closes[i] >= closes[i - 1] ? "up" : "down", ratio: v / avg });
            sum -= volumes[i - VOLUME_AVERAGE];
        }
        sum += v;
    });

    if (bars) {
        const { o, h, l } = bars;
        for (let i = 1; i < o.length; i++) {
            if (o[i] >= h[i - 1] * (1 + GAP_MIN)) out.push({ i, kind: "gap", dir: "up", ratio: o[i] / h[i - 1] - 1 });
            if (o[i] <= l[i - 1] * (1 - GAP_MIN)) out.push({ i, kind: "gap", dir: "down", ratio: 1 - o[i] / l[i - 1] });
        }
    }

    return out.sort((a, b) => a.i - b.i);
}

// A kind of signal in a few words, without one signal's numbers: "Golden cross", "Gap down".
export function signalType(kind: SignalKind, dir: Signal["dir"]): string {
    const up = dir === "up";
    switch (kind) {
        case "ma":
            return up ? "Golden cross" : "Death cross";
        case "long":
            return `Close ${up ? "above" : "below"} the ${PERIODS.smaLong}-bar average`;
        case "zero":
            return `MACD crossed ${up ? "above" : "below"} zero`;
        case "adx":
            return up ? "Uptrend starting (ADX)" : "Downtrend starting (ADX)";
        case "macd":
            return `MACD crossed ${up ? "above" : "below"} its signal`;
        case "rsi":
            return up ? "RSI into overbought" : "RSI into oversold";
        case "bollinger":
            return up ? "Close above the upper band" : "Close below the lower band";
        case "breakout":
            return up ? `New ${PERIODS.breakout}-bar high` : `New ${PERIODS.breakout}-bar low`;
        case "supertrend":
            return `Supertrend turned ${up ? "up" : "down"}`;
        case "stochastic":
            return up ? "Stochastic turned up while oversold" : "Stochastic turned down while overbought";
        case "divergence":
            return up ? "RSI divergence at a low" : "RSI divergence at a high";
        case "squeeze":
            return `Squeeze, close ${up ? "above" : "below"} the middle band`;
        case "volume":
            return `Volume spike on ${up ? "an up" : "a down"} bar`;
        case "gap":
            return up ? "Gap up" : "Gap down";
    }
}

// "Golden cross: SMA 20 above SMA 50", for the hover readout and row tags' titles.
// Whether the bands' width (bandWidth) at bar i is narrower than at every one of the SQUEEZE_BARS before it.
export function squeezed(width: Line, i: number): boolean {
    const w = width[i];
    const past = width.slice(Math.max(0, i - SQUEEZE_BARS), i);
    return w != null && past.length === SQUEEZE_BARS && past.every((p) => p != null && w < p);
}

export function signalLabel(s: Signal): string {
    const { smaFast, smaSlow } = PERIODS;
    const [low, high] = RSI_BANDS;
    const up = s.dir === "up";
    switch (s.kind) {
        case "ma":
            return up
                ? `Golden cross: SMA ${smaFast} above SMA ${smaSlow}`
                : `Death cross: SMA ${smaFast} below SMA ${smaSlow}`;
        case "long":
            return `Closed ${up ? "above" : "below"} SMA ${PERIODS.smaLong}`;
        case "zero":
            return `MACD crossed ${up ? "above" : "below"} zero: EMA ${PERIODS.macd.fast} ${up ? "above" : "below"} EMA ${PERIODS.macd.slow}`;
        case "adx":
            return `ADX ${PERIODS.adx} rose above ${ADX_TREND}, ${up ? "+DI" : "−DI"} leading`;
        case "macd":
            return `MACD crossed ${up ? "above" : "below"} its signal`;
        case "rsi":
            return up ? `RSI above ${high} (overbought)` : `RSI below ${low} (oversold)`;
        case "bollinger":
            return `Closed ${up ? "above the upper" : "below the lower"} Bollinger Band`;
        case "breakout":
            return `Closed ${up ? "above" : "below"} the ${up ? "highest" : "lowest"} close of the ${PERIODS.breakout} bars before`;
        case "supertrend":
            return `Supertrend (${PERIODS.supertrend.n}, ${PERIODS.supertrend.k}) flipped ${up ? "below" : "above"} the price`;
        case "stochastic":
            return up
                ? `Stochastic %K crossed above %D under ${STOCHASTIC_BANDS[0]}`
                : `Stochastic %K crossed below %D over ${STOCHASTIC_BANDS[1]}`;
        case "divergence":
            return up ? "A lower low in price on a higher RSI" : "A higher high in price on a lower RSI";
        case "squeeze":
            return `Bollinger Bands at their narrowest in ${SQUEEZE_BARS} bars, close ${up ? "above" : "below"} the middle`;
        case "volume":
            return `Volume ${(s.ratio ?? VOLUME_SPIKE).toFixed(1)}× its ${VOLUME_AVERAGE}-bar average`;
        case "gap":
            return `Gapped ${up ? "up" : "down"} ${((s.ratio ?? GAP_MIN) * 100).toFixed(1)}% ${up ? "over the high" : "under the low"} before`;
    }
}
