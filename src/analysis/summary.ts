// The technical summary's rows (features/instrument/tables.ts draws them): where an instrument stands, from its daily
// bars, in groups named as the chart's indicator menus. Its performance (returns, 52-week range, risk and, with a
// benchmark, relative strength, beta and correlation), trend, momentum, volatility, and volume.

import type { Quote } from "../data/market";
import { change, direction, percent, ratio } from "../lib/format";
import type { Point } from "./bars";
import { strength } from "./daily";
import {
    ADX_TREND,
    adx,
    atr,
    bollinger,
    cmf,
    drawdown,
    macd,
    mfi,
    PERIODS,
    roc,
    rsi,
    RSI_BANDS,
    sma,
    STOCHASTIC_BANDS,
    stochastic,
    supertrend,
    volatility,
} from "./indicators";
import { beta, correlation, PERIOD_LABELS, periodReturn, QUARTER_BARS, sharpe, YEAR_BARS } from "./performance";
import { type Signal, signalLabel, SQUEEZE_BARS } from "./signals";

// The groups, in order; Settings > Charts picks which start open. Those after Performance are named as the
// indicator menus.
export const SUMMARY_GROUPS = ["Performance", "Trend", "Momentum", "Volatility", "Volume"] as const;

export type SummaryGroup = (typeof SUMMARY_GROUPS)[number];

export type SummaryRow = [string, string, string?]; // label, value, direction class (up, down, flat)

// The groups with any rows, in order. `found` is the chart's signals on `daily`, for the latest one.
export function summaryRows(
    daily: Point[],
    q: Quote,
    bench: { symbol: string; pts: Point[] } | null,
    found: Signal[]
): [SummaryGroup, SummaryRow[]][] {
    const [times, closes, highs, lows, volumes] = (["t", "c", "h", "l", "v"] as const).map((k) =>
        daily.map((p) => p[k])
    );
    const last = closes[closes.length - 1];
    const zone = (v: number, [low, high]: readonly [number, number]) =>
        v >= high ? "overbought" : v <= low ? "oversold" : "neutral";
    const groups: [SummaryGroup, SummaryRow[]][] = [];
    const group = (title: SummaryGroup) => {
        const rows: SummaryRow[] = [];
        groups.push([title, rows]);
        return rows;
    };

    const perf = group("Performance");
    for (const [period, label] of PERIOD_LABELS) {
        const ret = periodReturn(times, closes, period);
        if (ret != null) perf.push([`Return, ${label}`, percent(ret), direction(1, 1 + ret)]);
    }
    if (q.price != null && q.fiftyTwoWeekHigh)
        perf.push(["From 52-week high", percent(q.price / q.fiftyTwoWeekHigh - 1), "down"]);
    if (q.price != null && q.fiftyTwoWeekLow)
        perf.push(["From 52-week low", percent(q.price / q.fiftyTwoWeekLow - 1), "up"]);
    const sr = sharpe(closes);
    if (sr != null) perf.push(["Sharpe ratio, 1 year", ratio(sr)]);
    if (bench) {
        const a = { t: times, c: closes };
        const b = { t: bench.pts.map((p) => p.t), c: bench.pts.map((p) => p.c) };
        const rs = strength(daily, bench.pts);
        const bt = beta(a, b, YEAR_BARS);
        const cr = correlation(a, b, QUARTER_BARS);
        if (rs != null) perf.push([`Against ${bench.symbol}, 3 months`, percent(rs), direction(1, 1 + rs)]);
        if (bt != null) perf.push([`Beta against ${bench.symbol}, 1 year`, ratio(bt)]);
        if (cr != null) perf.push([`Correlation with ${bench.symbol}, 3 months`, ratio(cr)]);
    }

    const trend = group("Trend");
    for (const n of [PERIODS.smaSlow, PERIODS.smaLong]) {
        const avg = sma(closes, n).at(-1);
        if (avg) trend.push([`Against its ${n}-day average`, percent(last / avg - 1), direction(avg, last)]);
    }
    const st = supertrend(highs, lows, closes).dir.at(-1);
    if (st) trend.push(["Supertrend", st > 0 ? "Uptrend" : "Downtrend", st > 0 ? "up" : "down"]);
    const ax = adx(highs, lows, closes);
    const [strengthNow, plus, minus] = [ax.adx.at(-1), ax.plus.at(-1), ax.minus.at(-1)];
    if (strengthNow != null && plus != null && minus != null)
        trend.push([
            `ADX ${PERIODS.adx}`,
            `${Math.round(strengthNow)}, ${strengthNow >= ADX_TREND ? (plus >= minus ? "trending up" : "trending down") : "no clear trend"}`,
            strengthNow >= ADX_TREND ? (plus >= minus ? "up" : "down") : undefined,
        ]);
    const latest = found.at(-1);
    if (latest) {
        const ago = daily.length - 1 - latest.i;
        trend.push([
            "Latest signal",
            `${signalLabel(latest)}, ${ago ? `${ago} day${ago > 1 ? "s" : ""} ago` : "today"}`,
            latest.dir,
        ]);
    }

    const mom = group("Momentum");
    const r = rsi(closes).at(-1);
    if (r != null) mom.push([`RSI ${PERIODS.rsi}`, `${Math.round(r)}, ${zone(r, RSI_BANDS)}`]);
    const m = macd(closes);
    const [line, signal] = [m.macd.at(-1), m.signal.at(-1)];
    if (line != null && signal != null)
        mom.push(["MACD", line >= signal ? "Above its signal" : "Below its signal", line >= signal ? "up" : "down"]);
    const k = stochastic(highs, lows, closes).k.at(-1);
    if (k != null)
        mom.push([`Stochastic %K ${PERIODS.stochastic.n}`, `${Math.round(k)}, ${zone(k, STOCHASTIC_BANDS)}`]);
    const rc = roc(closes).at(-1);
    if (rc != null) mom.push([`Rate of change, ${PERIODS.roc} days`, `${change(rc)}%`, direction(100, 100 + rc)]);

    const vola = group("Volatility");
    const vol = volatility(closes, YEAR_BARS).at(-1);
    if (vol != null) vola.push([`Volatility, ${PERIODS.volatility} days`, `${vol.toFixed(1)}% a year`]);
    const at = atr(highs, lows, closes).at(-1);
    if (at != null && last) vola.push([`ATR ${PERIODS.atr}, of the price`, `${((at / last) * 100).toFixed(1)}%`]);
    const bb = bollinger(closes);
    const [up, low] = [bb.upper.at(-1), bb.lower.at(-1)];
    if (up != null && low != null) {
        const width = bb.mid.map((mid, i) => (mid ? ((bb.upper[i] as number) - (bb.lower[i] as number)) / mid : null));
        const past = width.slice(-SQUEEZE_BARS - 1, -1);
        const now = width[width.length - 1] as number;
        const squeezed = past.length === SQUEEZE_BARS && past.every((w) => w != null && now <= w);
        const where = last > up ? "Above the upper band" : last < low ? "Below the lower band" : "Inside the bands";
        vola.push(["Bollinger Bands", squeezed ? `${where}, squeezed` : where]);
    }
    const year = closes.slice(-YEAR_BARS);
    const drop = Math.min(...drawdown(year).map((v) => v ?? 0));
    if (year.length > 1) vola.push(["Largest drop, 1 year", percent(drop / 100), drop < 0 ? "down" : "flat"]);

    // Indices often come without volume; these rows need it.
    if (volumes.some((v) => v > 0)) {
        const flow = group("Volume");
        const prior = volumes.slice(-PERIODS.volatility - 1, -1);
        const avg = prior.reduce((s, v) => s + v, 0) / prior.length;
        if (avg)
            flow.push([
                `Volume against its ${prior.length}-day average`,
                `${ratio(volumes[volumes.length - 1] / avg)}×`,
            ]);
        const mf = mfi(highs, lows, closes, volumes).at(-1);
        if (mf != null) flow.push([`MFI ${PERIODS.mfi}`, `${Math.round(mf)}, ${zone(mf, STOCHASTIC_BANDS)}`]);
        const cf = cmf(highs, lows, closes, volumes).at(-1);
        if (cf != null)
            flow.push([
                `Chaikin money flow ${PERIODS.cmf}`,
                `${ratio(cf)}, ${cf >= 0 ? "buying" : "selling"}`,
                cf >= 0 ? "up" : "down",
            ]);
    }

    return groups.filter(([, rows]) => rows.length);
}
