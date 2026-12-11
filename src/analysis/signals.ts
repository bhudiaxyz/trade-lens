// Signals: bars where an indicator crossed a level or another line, found over a run of closes and volumes (oldest
// first, no gaps). They record what happened, with the way the cross went; they aren't predictions or advice.

import { bollinger, type Line, macd, PERIODS, rsi, RSI_BANDS, sma } from "./indicators";

export const VOLUME_SPIKE = 2; // volume at least this many times its trailing average
export const VOLUME_AVERAGE = 20; // bars in that average

export type SignalKind = "ma" | "macd" | "rsi" | "bollinger" | "volume";
export type Signal = { i: number; kind: SignalKind; dir: "up" | "down"; ratio?: number }; // ratio: volume only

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

export function signals(closes: number[], volumes: number[]): Signal[] {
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

    return out.sort((a, b) => a.i - b.i);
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
        case "volume":
            return `Volume ${(s.ratio ?? VOLUME_SPIKE).toFixed(1)}× its ${VOLUME_AVERAGE}-bar average`;
    }
}

// A few words for a watchlist row's tag.
export function signalShort(s: Signal): string {
    const [low, high] = RSI_BANDS;
    const up = s.dir === "up";
    switch (s.kind) {
        case "ma":
            return up ? "Golden cross" : "Death cross";
        case "macd":
            return `MACD ${up ? "▲" : "▼"}`;
        case "rsi":
            return up ? `RSI > ${high}` : `RSI < ${low}`;
        case "bollinger":
            return up ? "Above band" : "Below band";
        case "volume":
            return `Vol ${(s.ratio ?? VOLUME_SPIKE).toFixed(1)}×`;
    }
}
