// The studies the price chart draws over the price, each with a legend key (`cls`) and its values in the hover
// readout: SMA 20 and 50, with SMA 200 on daily bars (the long-term trend) and VWAP over one day; EMA 20 and 50;
// Supertrend, in the colour of its side; parabolic SAR as dots; Keltner and Donchian channels.

import type { Range } from "../data/market";
import {
    barsPerYear,
    donchian,
    ema,
    isIntraday,
    keltner,
    type Line,
    parabolicSar,
    PERIODS,
    sma,
    supertrend,
    vwap,
} from "../analysis/indicators";
import type { Study } from "../config/chart-options";
import { type Point } from "../analysis/bars";

const DAILY_PER_YEAR = 200; // bars a year above which they're daily, so SMA 200 is the 200-day average

// Its lines (or dots), and `value` when the readout should show one line's values rather than each line's
// (Supertrend, split by side into two).
export type Overlay = {
    cls: string;
    label: string;
    lines: { cls: string; line: Line; dots?: boolean }[];
    value?: Line;
};

export function overlays(pts: Point[], studies: ReadonlySet<Study>, range: Range): Overlay[] {
    const closes = pts.map((p) => p.c);
    const times = pts.map((p) => p.t);
    const [highs, lows] = [pts.map((p) => p.h), pts.map((p) => p.l)];
    const daily = !isIntraday(times) && barsPerYear(times) > DAILY_PER_YEAR;
    const over: Overlay[] = [];
    const one = (cls: string, label: string, line: Line): Overlay => ({ cls, label, lines: [{ cls, line }] });
    if (studies.has("ma")) {
        over.push(
            one("study-a", `SMA ${PERIODS.smaFast}`, sma(closes, PERIODS.smaFast)),
            one("study-c", `SMA ${PERIODS.smaSlow}`, sma(closes, PERIODS.smaSlow))
        );
        if (daily && pts.length > PERIODS.smaLong)
            over.push(one("study-m", `SMA ${PERIODS.smaLong}`, sma(closes, PERIODS.smaLong)));
        if (range === "1d" && isIntraday(times))
            over.push(
                one(
                    "study-m",
                    "VWAP",
                    vwap(
                        highs,
                        lows,
                        closes,
                        pts.map((p) => p.v)
                    )
                )
            );
    }
    if (studies.has("ema"))
        over.push(
            one("study-a dashed", `EMA ${PERIODS.smaFast}`, ema(closes, PERIODS.smaFast)),
            one("study-c dashed", `EMA ${PERIODS.smaSlow}`, ema(closes, PERIODS.smaSlow))
        );
    if (studies.has("supertrend")) {
        const st = supertrend(highs, lows, closes);
        // Split by side; each side's line runs one bar into the next, so a flip reads as a step, not a gap.
        const side = (d: 1 | -1) => st.line.map((v, i) => (st.dir[i] === d || st.dir[i - 1] === d ? v : null));
        over.push({
            cls: "trend-up",
            label: `Supertrend ${PERIODS.supertrend.n}, ${PERIODS.supertrend.k}`,
            lines: [
                { cls: "trend-up", line: side(1) },
                { cls: "trend-down", line: side(-1) },
            ],
            value: st.line,
        });
    }
    if (studies.has("sar"))
        over.push({
            cls: "study-b",
            label: "SAR",
            lines: [{ cls: "sar", line: parabolicSar(highs, lows), dots: true }],
        });
    if (studies.has("keltner")) {
        const k = keltner(highs, lows, closes);
        const { n, k: mult } = PERIODS.keltner;
        over.push({
            cls: "study-a",
            label: `KC ${n}, ${mult}`,
            lines: [
                { cls: "study-a dotted", line: k.upper },
                { cls: "study-a dotted", line: k.lower },
            ],
        });
    }
    if (studies.has("donchian")) {
        const d = donchian(highs, lows);
        over.push({
            cls: "study-c",
            label: `DC ${PERIODS.donchian}`,
            lines: [
                { cls: "study-c dotted", line: d.upper },
                { cls: "study-c dotted", line: d.lower },
            ],
        });
    }
    return over;
}
