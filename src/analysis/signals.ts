// Signals: bars where an indicator crossed a level or another line, found over a run of closes and volumes (oldest
// first, no gaps), and gaps over opens, highs and lows where the source has them. They record what happened, with the way the cross went; they aren't predictions or advice.

import { bollinger, type Line, macd, PERIODS, priorExtreme, rsi, RSI_BANDS, sma } from "./indicators";

export const VOLUME_SPIKE = 2; // volume at least this many times its trailing average

export const VOLUME_AVERAGE = 20; // bars in that average

export const GAP_MIN = 0.01; // an open at least this share beyond the bar before's high or low

export type SignalKind = "ma" | "macd" | "rsi" | "bollinger" | "breakout" | "volume" | "gap";

export type Signal = { i: number; kind: SignalKind; dir: "up" | "down"; ratio?: number }; // ratio: volume's multiple, a gap's size

// A watchlist row tag's code; the way the cross went is shown beside it.
export const SIGNAL_CODES: Record<SignalKind, string> = {
    ma: "MA",
    macd: "MACD",
    rsi: "RSI",
    bollinger: "BB",
    breakout: "20D",
    volume: "Vol",
    gap: "Gap",
};

// The kinds in the order the screener offers them, with their names.
export const SIGNAL_NAMES: readonly [SignalKind, string][] = [
    ["ma", "Moving averages"],
    ["macd", "MACD"],
    ["rsi", "RSI"],
    ["bollinger", "Bollinger Bands"],
    ["breakout", "20-day breakouts"],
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

// `bars` gives opens, highs and lows for gaps; leave it out when the source has only closes.
export function signals(
    closes: number[],
    volumes: number[],
    bars?: { o: number[]; h: number[]; l: number[] }
): Signal[] {
    const out: Signal[] = [];
    crosses(sma(closes, PERIODS.smaFast), sma(closes, PERIODS.smaSlow), "ma", out);
    const m = macd(closes);
    crosses(m.macd, m.signal, "macd", out);

    // RSI going into overbought or oversold, and closes going outside the Bollinger Bands; not coming back.
    const [low, high] = RSI_BANDS;
    const r = rsi(closes);
    const bands = bollinger(closes);
    out.push(...into(r, high, "up", "rsi"), ...into(r, low, "down", "rsi"));
    out.push(...into(closes, bands.upper, "up", "bollinger"), ...into(closes, bands.lower, "down", "bollinger"));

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
        case "macd":
            return `MACD crossed ${up ? "above" : "below"} its signal`;
        case "rsi":
            return up ? "RSI into overbought" : "RSI into oversold";
        case "bollinger":
            return up ? "Close above the upper band" : "Close below the lower band";
        case "breakout":
            return up ? `New ${PERIODS.breakout}-bar high` : `New ${PERIODS.breakout}-bar low`;
        case "volume":
            return `Volume spike on ${up ? "an up" : "a down"} bar`;
        case "gap":
            return up ? "Gap up" : "Gap down";
    }
}

// "Golden cross: SMA 20 above SMA 50", for the hover readout and row tags' titles.
export function signalLabel(s: Signal): string {
    const { smaFast, smaSlow } = PERIODS;
    const [low, high] = RSI_BANDS;
    const up = s.dir === "up";
    switch (s.kind) {
        case "ma":
            return up
                ? `Golden cross: SMA ${smaFast} above SMA ${smaSlow}`
                : `Death cross: SMA ${smaFast} below SMA ${smaSlow}`;
        case "macd":
            return `MACD crossed ${up ? "above" : "below"} its signal`;
        case "rsi":
            return up ? `RSI above ${high} (overbought)` : `RSI below ${low} (oversold)`;
        case "bollinger":
            return `Closed ${up ? "above the upper" : "below the lower"} Bollinger Band`;
        case "breakout":
            return `Closed ${up ? "above" : "below"} the ${up ? "highest" : "lowest"} close of the ${PERIODS.breakout} bars before`;
        case "volume":
            return `Volume ${(s.ratio ?? VOLUME_SPIKE).toFixed(1)}× its ${VOLUME_AVERAGE}-bar average`;
        case "gap":
            return `Gapped ${up ? "up" : "down"} ${((s.ratio ?? GAP_MIN) * 100).toFixed(1)}% ${up ? "over the high" : "under the low"} before`;
    }
}
