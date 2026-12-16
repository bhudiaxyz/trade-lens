// Smoke tests for the pure code (lib/ and analysis/): the indicator and performance maths, signals, the backtest,
// the daily figures, the screener's scan and the technical summary, number and date formatting, and the chart option
// tables. Run with `npm run smoke` (Deno, so no test framework). Exits non-zero on the first failure.

import * as I from "../src/analysis/indicators.ts";
import { backtest } from "../src/analysis/backtest.ts";
import { beta, correlation, periodReturn, seasonality, sharpe, trackRecord } from "../src/analysis/performance.ts";
import { SIGNAL_CODES, SIGNAL_NAMES, signalLabel, signals, SQUEEZE_BARS, squeezed } from "../src/analysis/signals.ts";
import { RANGES } from "../src/supabase/functions/_shared/market/types.ts";
import { dailyStats, risk, STOP_ATR, strength } from "../src/analysis/daily.ts";
import { scan } from "../src/analysis/screener.ts";
import { SUMMARY_GROUPS, summaryRows } from "../src/analysis/summary.ts";
import { INDICATORS, PANE_STUDIES, RANGE_LABELS, STUDY_GROUPS } from "../src/config/chart-options.ts";
import {
    chartDate,
    compact,
    DATE_FORMATS,
    date,
    dayMonth,
    marketTime,
    setDateFormat,
    percent,
    ratio,
    zoneLabel,
    zoneName,
} from "../src/lib/format.ts";

const D = I.DAY_S;

let count = 0;

function ok(cond: boolean, what: string): void {
    count++;
    if (!cond) throw new Error(`smoke: ${what}`);
}

const near = (a: number | null | undefined, b: number, e = 1e-6) => a != null && Math.abs(a - b) < e;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const last = <T>(l: readonly T[]) => l[l.length - 1];

// Indicators against known values: RSI on Wilder's sample data is 70.53 (as StockCharts shows it).
const ws = [
    44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614,
    46.282, 46.282,
];
const rsiW = I.rsi(ws);
ok(rsiW[13] === null && near(rsiW[14], 70.53, 0.01), `rsi ${rsiW[14]}`);
ok(same(I.sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]), "sma");
ok(same(I.ema([1, 2, 3, 4], 2), [null, 1.5, 1.5 / 3 + 2, 4 * (2 / 3) + (1.5 / 3 + 2) / 3]), "ema");
const flat = Array(60).fill(10);
const m = I.macd(flat);
ok(m.macd[24] === null && m.macd[25] === 0 && m.signal[32] === null && m.signal[33] === 0 && m.hist[59] === 0, "macd");
const bb = I.bollinger(flat);
ok(bb.upper[19] === 10 && bb.lower[59] === 10 && bb.mid[18] === null, "bollinger flat");
ok(near(I.bollinger([1, 2, 3, 4, 5], { n: 5, k: 2 }).upper[4], 3 + 2 * Math.sqrt(2), 1e-9), "bollinger sd");
const grow = Array.from({ length: 40 }, (_, i) => 100 * 1.01 ** i);
ok(near(I.volatility(grow, 252)[30], 0, 1e-9) && I.volatility(grow, 252)[19] === null, "volatility of a steady rise");
const alt = I.volatility(
    Array.from({ length: 30 }, (_, i) => (i % 2 ? 101 : 100)),
    252
)[29]!;
ok(alt > 15 && alt < 17, `volatility of a zigzag ${alt}`); // sd ~1.02% a bar × √252 ≈ 16.2%

// Bar-based indicators on a steady rise (high and low 1 either side of the close) and its mirror.
const N = 80;
const up = Array.from({ length: N }, (_, i) => 100 + i);
const hiU = up.map((c) => c + 1);
const loU = up.map((c) => c - 1);
const dn = up.map((c) => 300 - c);
const hiD = dn.map((c) => c + 1);
const loD = dn.map((c) => c - 1);
const vol = up.map(() => 1000);
const st = I.stochastic(hiU, loU, up);
ok(near(last(st.k), (14 / 15) * 100), "stochastic %K");
ok(st.k[12] == null && st.k[13] != null && st.d[14] == null && st.d[15] != null, "stochastic warm-up");
ok(near(last(I.williamsR(hiU, loU, up)), -100 / 15), "williams %R");
ok(near(last(I.roc(up)), (179 / 167 - 1) * 100), "roc");
const flatN = up.map(() => 50);
ok(last(I.cci(flatN, flatN, flatN)) === 0 && last(I.cci(hiU, loU, up))! > 100, "cci");
ok(last(I.obv(up, vol)) === (N - 1) * 1000 && last(I.obv(dn, vol)) === -(N - 1) * 1000, "obv");
ok(last(I.mfi(hiU, loU, up, vol)) === 100 && last(I.mfi(hiD, loD, dn, vol)) === 0, "mfi");
ok(
    near(last(I.cmf(up, loU, up, vol)), 1) &&
        near(last(I.cmf(hiU, up, up, vol)), -1) &&
        near(last(I.cmf(hiU, loU, up, vol)), 0),
    "cmf"
);
ok(near(last(I.accumulation(up, loU, up, vol)), N * 1000), "accumulation/distribution");
const dc = I.donchian(hiU, loU);
ok(last(dc.upper) === hiU[N - 1] && last(dc.lower) === loU[N - 20], "donchian");
const kc = I.keltner(hiU, loU, up);
ok(near(last(kc.upper)! - last(kc.mid)!, 4) && near(last(kc.mid), last(I.ema(up, 20))!), "keltner");
const ax = I.adx(hiU, loU, up);
ok(near(last(ax.minus), 0) && last(ax.plus)! > 0 && near(last(ax.adx), 100), "adx on a steady rise");
ok(ax.adx[26] == null && ax.adx[27] != null, "adx warm-up");
const su = I.supertrend(hiU, loU, up);
const sd = I.supertrend(hiD, loD, dn);
ok(last(su.dir) === 1 && last(su.line)! < last(up) && last(sd.dir) === -1 && last(sd.line)! > last(dn), "supertrend");
const rf = [...up, ...up.slice().reverse()];
const hrf = rf.map((c) => c + 1);
const lrf = rf.map((c) => c - 1);
const flips = I.supertrend(hrf, lrf, rf).dir.filter((d, i, a) => d != null && a[i - 1] != null && d !== a[i - 1]);
ok(flips.length === 1, `supertrend flips ${flips.length}`);
ok(
    I.parabolicSar(hiU, loU)
        .slice(2)
        .every((v, i) => v! <= loU[i + 2]),
    "sar under the lows on a rise"
);
ok(
    I.parabolicSar(hrf, lrf)
        .slice(N + 10)
        .every((v, i) => v! >= hrf[N + 10 + i]),
    "sar over the highs after the turn"
);
ok(near(I.atr(hiU, loU, up, 14)[13], 2) && I.atr(hiU, loU, up, 14)[12] === null, "atr of 2-wide bars");
ok(same(I.drawdown([100, 120, 90, 130]), [0, 0, -25, 0]), "drawdown");
const vw = I.vwap([11, 21], [9, 19], [10, 20], [1, 3]);
ok(vw[0] === 10 && near(vw[1], 17.5), "vwap");
const saw = Array.from({ length: 120 }, (_, i) => 100 + 10 * Math.sin((i / 20) * 2 * Math.PI));
const lv = I.levels(
    saw.map((v) => v + 0.5),
    saw.map((v) => v - 0.5),
    4
);
ok(lv.length === 2 && lv.some((l) => near(l.price, 110.5, 0.6)) && lv.some((l) => near(l.price, 89.5, 0.6)), "levels");

// Pivots from the session before the latest: daily bars use the bar before; intraday ones the whole day before.
const days = up.map((_, i) => i * D);
ok(same(I.pivots(days, hiU, loU, up), { p: up[N - 2], r1: up[N - 2] + 1, s1: up[N - 2] - 1 }), "daily pivots");
const twoDays = [0, 1].flatMap((d) => [0, 1, 2].map((k) => d * D + k * 3600));
const pv = I.pivots(twoDays, [11, 14, 12, 20, 20, 20], [9, 10, 8, 1, 1, 1], [10, 12, 9, 5, 5, 5])!;
ok(near(pv.p, (14 + 8 + 9) / 3) && near(pv.r1, 2 * pv.p - 8) && near(pv.s1, 2 * pv.p - 14), "intraday pivots");
ok(I.pivots([0, 3600], [1, 1], [1, 1], [1, 1]) === null, "no session before");
const ha = I.heikinAshi([10, 11], [12, 13], [9, 10], [11, 12]);
ok(same(ha.c, [10.5, 11.5]) && same(ha.o, [10.5, 10.5]) && same(ha.h, [12, 13]) && same(ha.l, [9, 10]), "heikin-ashi");

// Rebasing a comparison: daily bars match on the UTC day, even when the other market opens hours earlier.
const day0 = 1_700_000_000 - (1_700_000_000 % D);
const us = [0, 1, 2, 3].map((d) => day0 + d * D + 14.5 * 3600);
const uk = [0, 1, 2, 3].map((d) => day0 + d * D + 8 * 3600);
ok(same(I.rebase(us, [100, 110, 121, 100], uk, [50, 55, 50, 75]).line, [100, 110, 100, 150]), "rebase");
const late = I.rebase(us, [100, 110, 121, 100], uk.slice(2), [50, 75]);
ok(same(late.line, [null, null, 121, 181.5]) && late.base === 2, "rebase onto a later start");
const t5 = [0, 300, 600, 900].map((s) => 1_700_000_000 + s);
ok(same(I.rebase(t5, [10, 10, 10, 10], [t5[0], t5[2]], [5, 10]).line, [10, 10, 20, 20]), "rebase intraday");
ok(!I.isIntraday([0, 1, 2, 3, 4, 7, 8].map((d) => d * D)) && I.isIntraday(t5) && !I.isIntraday([1]), "isIntraday");
const fiveDay = [0, 1, 2, 3, 4].flatMap((d) => Array.from({ length: 26 }, (_, i) => d * D + 14.5 * 3600 + i * 900));
ok(Math.round(I.barsPerYear(fiveDay)) === 26 * 252, "bars per year, intraday");

// Performance: daily bars 2025-01-02 to 2026-01-02, closing at 100 plus the day's index.
const t0 = Date.UTC(2025, 0, 2) / 1000;
const times = Array.from({ length: 366 }, (_, i) => t0 + i * D);
const closes = times.map((_, i) => 100 + i);
ok(near(periodReturn(times, closes, "1w"), closes[365] / closes[358] - 1, 1e-9), "1w return");
ok(near(periodReturn(times, closes, "ytd"), closes[365] / closes[363] - 1, 1e-9), "ytd from the 31 Dec close");
ok(near(periodReturn(times, closes, "1y"), closes[365] / closes[0] - 1, 1e-9), "1y return");
ok(periodReturn(times.slice(200), closes.slice(200), "1y") === null, "1y return on too short a series");
const wav = times.map((_, i) => 100 + 10 * Math.sin(i / 3));
const inv = times.map((_, i) => 100 - 10 * Math.sin(i / 3));
ok(near(correlation({ t: times, c: wav }, { t: times, c: wav }, 63), 1, 1e-9), "self correlation");
ok(correlation({ t: times, c: wav }, { t: times, c: inv }, 63)! < -0.99, "mirrored correlation");
ok(correlation({ t: times.slice(0, 10), c: wav.slice(0, 10) }, { t: times, c: wav }, 63) === null, "too few bars");
const dbl = wav.map((w) => 100 * (1 + 2 * (w / 100 - 1)));
const bt = beta({ t: times, c: dbl }, { t: times, c: wav }, 252)!;
ok(bt > 1.8 && bt < 2.2, `beta ${bt}`);
const tr = trackRecord(
    [0, 10, 360].map((i) => ({ i, kind: "ma" as const, dir: "up" as const })),
    closes
);
ok(tr.length === 1 && tr[0].n === 2 && tr[0].higher === 1, `track record ${JSON.stringify(tr)}`);
ok(near(tr[0].median, (120 / 100 - 1 + (130 / 110 - 1)) / 2, 1e-9), "track record median");
const months = Array.from({ length: 25 }, (_, i) => Date.UTC(2023, i, 1) / 1000);
const sea = seasonality(
    months,
    months.map((_, i) => 100 * 1.01 ** i * (i % 12 === 3 ? 0.9 : 1))
);
ok(sea[3].mean < 0 && sea[3].higher === 0 && sea[3].n === 2 && sea[5].mean > 0, "seasonality: April dips");
ok(sea[0].n === 1, "seasonality drops the last, partial bar");

const zig = Array.from({ length: 101 }, (_, i) => 100 * (1.02 * 0.99) ** Math.floor(i / 2) * (i % 2 ? 1.02 : 1));
const zm = 0.005;
const zsd = Math.sqrt((50 * (0.02 - zm) ** 2 + 50 * (-0.01 - zm) ** 2) / 99);
ok(near(sharpe(zig), (zm / zsd) * Math.sqrt(252), 1e-6), `sharpe ${sharpe(zig)}`);
ok(sharpe(zig.slice(0, 10)) === null, "sharpe on too few moves");

// Backtest: buy at bar 1's open, sell at bar 3's, 0.1% each way; then a buy with no sell, valued at the last close.
const tenUp = [100, 110, 121, 133.1, 146.41];
const [test] = backtest(
    [
        { i: 0, kind: "ma", dir: "up" },
        { i: 2, kind: "ma", dir: "down" },
    ],
    tenUp,
    tenUp
);
ok(test.trades === 1 && test.hit === 1 && near(test.total, 1.21 * 0.999 ** 2 - 1), `backtest total ${test.total}`);
ok(
    near(test.exposure, 2 / 5) && near(test.drawdown, -0.001),
    `backtest exposure ${test.exposure}, drawdown ${test.drawdown}`
);
const [open] = backtest([{ i: 1, kind: "ma", dir: "up" }], tenUp, tenUp);
ok(open.trades === 1 && near(open.total, 1.21 * 0.999 - 1), `backtest open trade ${open.total}`);
ok(!backtest([{ i: 1, kind: "ma", dir: "down" }], tenUp, tenUp).length, "backtest: no buys, no rows");

// Signals.
const vee = [...Array(80)].map((_, i) => 200 - i).concat([...Array(80)].map((_, i) => 121 + i * 2));
const sv = signals(
    vee,
    vee.map(() => 1000)
);
const crosses = sv.filter((s) => s.kind === "ma");
ok(crosses.length === 1 && crosses[0].dir === "up" && crosses[0].i > 80, "one golden cross, after the turn");
ok(!sv.some((s) => s.kind === "volume"), "flat volume has no spike");
ok(
    same(
        sv.filter((s) => s.kind === "zero").map((s) => s.dir),
        ["up"]
    ),
    "MACD over zero once, after the turn"
);
const longRun = [...Array(220)].map((_, i) => 300 - i * 0.5).concat([...Array(60)].map((_, i) => 190 + i * 3));
const lr = signals(
    longRun,
    longRun.map(() => 1)
).filter((s) => s.kind === "long");
ok(lr.length === 1 && lr[0].dir === "up" && lr[0].i > 220, `200-bar cross ${JSON.stringify(lr)}`);
const fall = [...Array(60)].map((_, i) => 100 + Math.sin(i) * 2 - (i > 30 ? (i - 30) * 3 : 0));
const rf2 = signals(
    fall,
    fall.map(() => 1)
).filter((s) => s.kind === "rsi");
ok(
    same(
        rf2.map((s) => s.dir),
        ["down"]
    ),
    "RSI into oversold once"
);
const hump = [...Array(40)]
    .map((_, i) => 100 + Math.sin(i) * 0.5)
    .concat(
        [...Array(20)].map((_, i) => 100 + (i + 1) * 3),
        [...Array(40)].map((_, i) => 160 - (i + 1) * 0.6)
    );
const rh = I.rsi(hump);
const hs = signals(
    hump,
    hump.map(() => 1)
).filter((s) => s.kind === "rsi");
ok(hs.filter((s) => s.dir === "up").length === 1, "RSI into overbought once");
ok(
    hs.every((s) => (s.dir === "up" ? rh[s.i]! > 70 : rh[s.i]! < 30)),
    "RSI leaving a zone isn't a signal"
);
const spike = signals(
    [...Array(40)].map((_, i) => 100 + i),
    [...Array(40)].map((_, i) => (i === 30 ? 3000 : 1000))
).filter((s) => s.kind === "volume");
ok(
    same(
        spike.map((s) => [s.i, s.dir, s.ratio]),
        [[30, "up", 3]]
    ),
    "volume spike"
);
ok(signalLabel(spike[0]) === "Volume 3.0× its 20-bar average", signalLabel(spike[0]));
ok(same(signals([1, 2, 3], [1, 1, 1]), []), "too short for any signal");
const gc = [100, 100, 104, 104];
const gaps = signals(
    gc,
    gc.map(() => 1),
    { o: [100, 100, 103.5, 104], h: [100.5, 100.5, 105, 105], l: [99.5, 99.5, 103, 103] }
).filter((s) => s.kind === "gap");
ok(gaps.length === 1 && gaps[0].i === 2 && gaps[0].dir === "up", "gap up");
ok(signalLabel(gaps[0]) === "Gapped up 3.0% over the high before", signalLabel(gaps[0]));
const rising = [...Array(30)].map((_, i) => (i < 25 ? 100 + Math.sin(i) : 110 + i));
const bo = signals(
    rising,
    rising.map(() => 1)
).filter((s) => s.kind === "breakout");
ok(bo.length === 1 && bo[0].i === 25 && bo[0].dir === "up", "one breakout");
ok(
    signals(
        rf,
        rf.map(() => 1000),
        { o: rf, h: hrf, l: lrf }
    ).some((s) => s.kind === "supertrend" && s.dir === "down"),
    "supertrend flip"
);
// Chop (ADX low), then a steady fall: ADX rises through 25 once, with −DI leading.
const chopFall = [...Array(60)].map((_, i) => 100 + (i % 2 ? 1 : -1)).concat([...Array(40)].map((_, i) => 98 - i * 2));
const af = signals(
    chopFall,
    chopFall.map(() => 1000),
    { o: chopFall, h: chopFall.map((c) => c + 1), l: chopFall.map((c) => c - 1) }
).filter((s) => s.kind === "adx");
ok(af.length === 1 && af[0].dir === "down" && af[0].i > 60, `a downtrend starting (ADX) ${JSON.stringify(af)}`);
// A higher high on weaker momentum.
const wave = [
    ...Array.from({ length: 60 }, (_, i) => 100 + i * 2),
    ...Array.from({ length: 10 }, (_, i) => 218 - i * 3),
    ...Array.from({ length: 25 }, (_, i) => 191 + i * 1.2),
    ...Array.from({ length: 10 }, (_, i) => 219.8 - i * 3),
];
const dv = signals(
    wave,
    wave.map(() => 1000)
).filter((s) => s.kind === "divergence");
ok(dv.some((s) => s.dir === "down") && dv.every((s) => s.i >= 3), "bearish divergence, dated after its swing");
// Wide swings, then calm: one squeeze.
const sq = [
    ...Array.from({ length: 200 }, (_, i) => 100 + (i % 2 ? 5 : -5)),
    ...Array.from({ length: 40 }, (_, i) => 100 + (i % 2 ? 0.5 : -0.5) + i * 0.01),
];
const qs = signals(
    sq,
    sq.map(() => 1000)
).filter((s) => s.kind === "squeeze");
ok(qs.length === 1 && qs[0].i >= 200, `squeeze ${JSON.stringify(qs)}`);
const osc = Array.from({ length: 200 }, (_, i) => 100 + 10 * Math.sin(i / 5));
ok(
    signals(
        osc,
        osc.map(() => 1000)
    ).some((s) => s.kind === "stochastic"),
    "stochastic turns"
);

// Formatting (assumes an English locale for the separators).
ok(ratio(-0.004) === "0.00" && ratio(-1.234) === "−1.23" && ratio(0.5) === "0.50", "ratio");
const utc = chartDate("UTC", false);
const jan29 = Date.UTC(2026, 0, 29) / 1000;
ok(utc(jan29) === "29 Jan 2026", `default date ${utc(jan29)}`);
ok(
    same(
        DATE_FORMATS.map((f) => chartDate("UTC", false, f)(jan29)),
        ["29 Jan 2026", "29 Jan 26", "2026-01-29", "29/01/2026", "01/29/2026", "Jan 29, 2026"]
    ),
    "every date format"
);
setDateFormat("YYYY-MM-DD");
ok(date(jan29, "UTC") === "2026-01-29" && dayMonth(jan29, "UTC") === "01-29", "the user's date format");
setDateFormat("MMM DD, YYYY");
ok(dayMonth(jan29, "UTC") === "Jan 29", "an axis day in the user's order");
setDateFormat(DATE_FORMATS[0]);
ok(
    chartDate("Asia/Tokyo", true)(Date.UTC(2026, 11, 14, 23, 5) / 1000) === "14 Dec 2026 23:05" &&
        marketTime(Date.UTC(2026, 11, 14, 21, 0) / 1000, "America/New_York") === "14 Dec 2026 16:00 EST (21:00 UTC)" &&
        marketTime(Date.UTC(2026, 6, 14, 20, 0) / 1000, "America/New_York", "Europe/London") ===
            "14 Jul 2026 16:00 EDT (21:00 BST)",
    "times in UTC, 24-hour"
);
const [jan, jul] = [Date.UTC(2026, 0, 15, 12) / 1000, Date.UTC(2026, 6, 15, 12) / 1000];
ok(
    zoneName(jan, "Europe/London") === "GMT" &&
        zoneName(jul, "Europe/London") === "BST" &&
        zoneName(jan, "Australia/Sydney") === "AEDT" &&
        zoneName(jul, "Australia/Sydney") === "AEST" &&
        zoneName(jul, "Europe/Paris") === "CEST" &&
        zoneName(jul, "Asia/Tokyo") === "JST" &&
        zoneName(jan, "America/Santiago") === "CLST" &&
        zoneName(jul, "America/Santiago") === "CLT" &&
        zoneName(jul, "America/Phoenix") === "MST" &&
        zoneName(jul, "America/Lima") === "PET" &&
        zoneName(jul, "America/Argentina/Cordoba") === "Cordoba",
    "time zone names"
);
ok(
    zoneLabel("America/New_York") === "America/New_York (EST/EDT)" &&
        zoneLabel("Asia/Tokyo") === "Asia/Tokyo (JST)" &&
        zoneLabel("UTC") === "UTC" &&
        zoneLabel("America/Argentina/Cordoba") === "America/Argentina/Cordoba",
    "time zone labels"
);
ok(date(null) === "—" && date(Date.UTC(1987, 9, 19) / 1000, "UTC") === "19 Oct 1987", "date");
ok(percent(0.0123) === "+1.23%" && percent(-0.05) === "−5.00%" && percent(0) === "0.00%", "percent");
ok(
    compact(3.03e12) === "3.03tn" &&
        compact(2.41e10) === "24.10bn" &&
        compact(42_000) === "42k" &&
        compact(null) === "—",
    "compact"
);

// The option tables agree with each other and with the market function.
const listed = STUDY_GROUPS.flatMap((g) => g.studies.map((s) => s.study));
ok(new Set(listed).size === listed.length, "each study in one group");
ok(INDICATORS.every(([s]) => listed.includes(s)) && PANE_STUDIES.every((s) => listed.includes(s)), "known studies");
ok(
    same(
        RANGE_LABELS.map(([r]) => r),
        RANGES
    ),
    "a label for every range"
);
ok(same(SIGNAL_NAMES.map(([k]) => k).sort(), Object.keys(SIGNAL_CODES).sort()), "a name for every signal kind");

// Relative strength, the screener's scan and the technical summary, on a year of steady daily rises.
{
    const days = Array.from({ length: 260 }, (_, i) => i * D);
    const pt = (c: number, i: number, v = 0) => ({ t: days[i], c, v, o: c, h: c * 1.01, l: c * 0.99 });
    const rising = days.map((_, i) => pt(100 * 1.001 ** i, i, 1000));
    const level = days.map((_, i) => pt(100, i));
    ok(near(strength(rising, level), 1.001 ** 63 - 1, 1e-9), `strength ${strength(rising, level)}`);
    const series = (pts: typeof rising) => ({ t: pts.map((p) => p.t), c: pts.map((p) => p.c), v: pts.map((p) => p.v) });
    const quote = (c: number, high: number, low: number) =>
        ({ price: c, fiftyTwoWeekHigh: high, fiftyTwoWeekLow: low }) as Parameters<typeof summaryRows>[1];
    const top = last(rising).c;
    const item = (id: number) => ({ id, symbol: `S${id}`, name: "", kind: "stock", exchange: null, symbol_alt: null });
    const hits = scan(
        [item(1), item(2)],
        [
            { quote: quote(top, top, 90), series: series(rising) },
            { quote: quote(100, 150, 50), series: series(level) },
        ] as Parameters<typeof scan>[1],
        null
    );
    ok(
        same(
            hits.order.map((i) => i.id),
            [1]
        ) && hits.hits.get(1)?.has("high") === true,
        "scan: near a 52-week high"
    );
    const groups = summaryRows(rising, quote(top, top * 1.1, 90), { symbol: "IDX", pts: level }, []);
    ok(
        same(
            groups.map(([g]) => g),
            [...SUMMARY_GROUPS]
        ),
        `summary groups ${groups.map(([g]) => g)}`
    );
    ok(
        groups[0][1].some(
            ([k, v, dir]) => k === "Against IDX, 3 months" && v === percent(1.001 ** 63 - 1) && dir === "up"
        ),
        "summary: relative strength row"
    );
    ok(
        !summaryRows(level, quote(100, 100, 100), null, []).some(([g]) => g === "Volume"),
        "summary: no volume, no group"
    );
    const row = dailyStats(rising, quote(top, top * 1.25, 90), true, level);
    ok(
        near(row.fromHigh, -0.2) && near(row.relVol, 1) && near(row.rs, 1.001 ** 63 - 1, 1e-9) && row.atrPct != null,
        `daily stats ${JSON.stringify(row)}`
    );
    ok(dailyStats(level, undefined, false, null).atrPct === null, "daily stats: no highs, no ATR");
    const rk = risk(rising);
    const lastClose = rising[rising.length - 1].c;
    ok(
        rk != null && near(rk.share, rk.atr / lastClose, 1e-12) && near(rk.stop, lastClose - STOP_ATR * rk.atr, 1e-9),
        `risk ${JSON.stringify(rk)}`
    );
    ok(risk(rising.slice(0, 3)) === null, "risk: too few bars, none");
    const width = [...Array(SQUEEZE_BARS).fill(0.1), 0.05, 0.1];
    ok(
        squeezed(width, SQUEEZE_BARS) && !squeezed(width, SQUEEZE_BARS + 1) && !squeezed(width, SQUEEZE_BARS - 1),
        "squeeze: narrowest of the bars before, and only with all of them"
    );
    ok(!squeezed([...Array(SQUEEZE_BARS).fill(0.05), 0.05], SQUEEZE_BARS), "squeeze: as narrow isn't narrower");
    ok(
        STUDY_GROUPS.some((g) => g.studies.some((st) => st.name === `Relative strength index (${I.PERIODS.rsi})`)),
        "study names from PERIODS"
    );
}

console.log(`smoke: ${count} checks pass`);
