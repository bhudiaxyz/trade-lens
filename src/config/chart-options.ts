// What a price chart can show: its ranges, its comparisons, and its studies (indicators, marks and tables) in groups,
// each with its label, full name and what it shows; and the technical summary's sections. Shared by the instrument
// panel, the charts, Settings and Help.

import {
    ADX_TREND,
    CCI_BANDS,
    PERIODS as P,
    RSI_BANDS,
    STOCHASTIC_BANDS,
    WILLIAMS_BANDS,
} from "../analysis/indicators";
import type { Range } from "../data/market";

// The comparisons' classes, in order (their line colours: components.css, chart.css); a chart takes as many
// comparisons as there are.
export const COMPARE_CLASSES = ["compare", "compare-b", "compare-c"] as const;

// The technical summary's title under the chart (features/instrument/tables.ts); its groups are in analysis/summary.ts.
export const SUMMARY_TITLE = "Technical summary";

export const RANGE_LABELS: readonly [Range, string][] = [
    ["1d", "1D"],
    ["5d", "5D"],
    ["1mo", "1M"],
    ["6mo", "6M"],
    ["ytd", "YTD"],
    ["1y", "1Y"],
    ["2y", "2Y"],
    ["3y", "3Y"],
    ["5y", "5Y"],
    ["max", "MAX"],
];

export type Study =
    | "candles"
    | "heikin"
    | "log"
    | "signals"
    | "events"
    | "history"
    | "seasonality"
    | "ma"
    | "ema"
    | "supertrend"
    | "sar"
    | "adx"
    | "levels"
    | "pivots"
    | "rsi"
    | "macd"
    | "stochastic"
    | "roc"
    | "rs"
    | "williams"
    | "cci"
    | "bollinger"
    | "keltner"
    | "donchian"
    | "atr"
    | "volatility"
    | "drawdown"
    | "volume"
    | "obv"
    | "mfi"
    | "cmf"
    | "ad";

export type PaneStudy = Extract<
    Study,
    | "adx"
    | "rsi"
    | "macd"
    | "stochastic"
    | "roc"
    | "rs"
    | "williams"
    | "cci"
    | "atr"
    | "volatility"
    | "drawdown"
    | "obv"
    | "mfi"
    | "cmf"
    | "ad"
>;

export type StudyInfo = { study: Study; label: string; name: string; about: string };

export type StudyGroup = { title: string; about: string; studies: readonly StudyInfo[] };

// The studies in the groups the chart's toggles, Settings and Help show them in: the chart's style, marks and
// tables, then the indicators by what they measure. Each has a short label for its toggle, its full name (the
// toggle's tooltip, Settings' search and Help) and a line on what it shows (Help).
export const STUDY_GROUPS: readonly StudyGroup[] = [
    {
        title: "Chart",
        about: "How the price is drawn, what's marked on it, and the tables under it.",
        studies: [
            {
                study: "candles",
                label: "Candles",
                name: "Candles",
                about: "Each bar's open, high, low and close as a candlestick instead of a line of closes.",
            },
            {
                study: "heikin",
                label: "Heikin-Ashi",
                name: "Heikin-Ashi candles",
                about: "Candles averaged with the bar before, so runs of one colour show a trend; the readout keeps the real prices.",
            },
            {
                study: "log",
                label: "Log scale",
                name: "Log scale",
                about: "Equal percentage moves take equal heights, so long ranges read fairly.",
            },
            {
                study: "signals",
                label: "Signals",
                name: "Signals",
                about: "Marks bars where an indicator crossed, flipped or diverged, with a track record of what followed each kind.",
            },
            {
                study: "events",
                label: "Dividends",
                name: "Dividends and splits",
                about: "Marks each dividend (D) and split (S) on its bar.",
            },
            {
                study: "history",
                label: "History",
                name: "Price history",
                about: "A table of the range's bars, newest first: close, change and volume.",
            },
            {
                study: "seasonality",
                label: "Seasonality",
                name: "Seasonality",
                about: "Each calendar month's average move and how often it ended higher, over the full history.",
            },
        ],
    },
    {
        title: "Trend",
        about: "Which way the price is heading, and how strongly.",
        studies: [
            {
                study: "ma",
                label: "SMA",
                name: "Simple moving averages",
                about: `The average close over ${P.smaFast}, ${P.smaSlow} and (on daily bars) ${P.smaLong} bars; VWAP on 1D. A price above its averages is in an uptrend.`,
            },
            {
                study: "ema",
                label: "EMA",
                name: "Exponential moving averages",
                about: `Averages over ${P.smaFast} and ${P.smaSlow} bars that weight recent closes more, so they turn sooner than the simple ones.`,
            },
            {
                study: "supertrend",
                label: "Supertrend",
                name: `Supertrend (${P.supertrend.n}, ${P.supertrend.k})`,
                about: `A line ${P.supertrend.k} ATRs from the price that only moves with the trend, and flips side when a close crosses it.`,
            },
            {
                study: "sar",
                label: "SAR",
                name: "Parabolic SAR (stop and reverse)",
                about: "Dots that trail the price as a stop, speeding up as the trend extends, and flip when the price reaches them.",
            },
            {
                study: "adx",
                label: "ADX",
                name: `Average directional index (${P.adx})`,
                about: `How strong the trend is, whichever way (above ${ADX_TREND} is usually trending), with +DI and −DI for which side leads.`,
            },
            {
                study: "levels",
                label: "S/R",
                name: "Support and resistance",
                about: "Prices where this chart's swing highs and lows cluster: where it has turned before.",
            },
            {
                study: "pivots",
                label: "Pivots",
                name: "Pivot points",
                about: "The pivot P and its first resistance R1 and support S1, from the session before the latest: floor traders' levels for the day.",
            },
        ],
    },
    {
        title: "Momentum",
        about: "How fast the price is moving, and whether it's stretched.",
        studies: [
            {
                study: "rsi",
                label: "RSI",
                name: `Relative strength index (${P.rsi})`,
                about: `Recent gains against losses, 0 to 100: over ${RSI_BANDS[1]} is overbought, under ${RSI_BANDS[0]} oversold.`,
            },
            {
                study: "macd",
                label: "MACD",
                name: `MACD (${P.macd.fast}, ${P.macd.slow}, ${P.macd.signal})`,
                about: "The gap between two EMAs and its signal line; crossings mark momentum turning.",
            },
            {
                study: "stochastic",
                label: "Stochastic",
                name: `Stochastic (${P.stochastic.n}, ${P.stochastic.d})`,
                about: `Where the close sits in the last ${P.stochastic.n} bars' range, 0 to 100, with its ${P.stochastic.d}-bar average; over ${STOCHASTIC_BANDS[1]} overbought, under ${STOCHASTIC_BANDS[0]} oversold.`,
            },
            {
                study: "roc",
                label: "ROC",
                name: `Rate of change (${P.roc})`,
                about: `The percent move over the last ${P.roc} bars.`,
            },
            {
                study: "rs",
                label: "RS line",
                name: "Relative strength line",
                about: "How far the price is ahead of or behind the first comparison since the chart's start, in percent: rising while it outperforms.",
            },
            {
                study: "williams",
                label: "%R",
                name: `Williams %R (${P.williams})`,
                about: `How far the close is below the ${P.williams}-bar high, 0 to −100; above −${-WILLIAMS_BANDS[1]} overbought, below −${-WILLIAMS_BANDS[0]} oversold.`,
            },
            {
                study: "cci",
                label: "CCI",
                name: `Commodity channel index (${P.cci})`,
                about: `The typical price's distance from its average in units of its usual deviation; beyond ±${CCI_BANDS[1]} is unusual.`,
            },
        ],
    },
    {
        title: "Volatility",
        about: "How much the price swings.",
        studies: [
            {
                study: "bollinger",
                label: "Bollinger",
                name: `Bollinger Bands (${P.bollinger.n}, ${P.bollinger.k})`,
                about: `A ${P.bollinger.n}-bar average with bands ${P.bollinger.k} standard deviations either side; narrow bands often come before big moves.`,
            },
            {
                study: "keltner",
                label: "Keltner",
                name: `Keltner channels (${P.keltner.n}, ${P.keltner.k})`,
                about: `A ${P.keltner.n}-bar EMA with bands ${P.keltner.k} ATRs either side: smoother than Bollinger Bands.`,
            },
            {
                study: "donchian",
                label: "Donchian",
                name: `Donchian channels (${P.donchian})`,
                about: `The highest high and lowest low of the last ${P.donchian} bars; a close outside is a breakout.`,
            },
            {
                study: "atr",
                label: "ATR",
                name: `Average true range (${P.atr})`,
                about: "The average bar's range, gaps included, in price: a guide to stop distances.",
            },
            {
                study: "volatility",
                label: "Hist. vol.",
                name: `Historical volatility (${P.volatility})`,
                about: `The ${P.volatility}-bar standard deviation of moves, annualised in percent.`,
            },
            {
                study: "drawdown",
                label: "Drawdown",
                name: "Drawdown",
                about: "How far each close is below the highest close so far, in percent.",
            },
        ],
    },
    {
        title: "Volume",
        about: "Whether volume backs the moves. Indices and currencies often have no volume.",
        studies: [
            {
                study: "volume",
                label: "Volume",
                name: "Volume",
                about: "Shares traded each bar, green on an up close and red on a down one.",
            },
            {
                study: "obv",
                label: "OBV",
                name: "On-balance volume",
                about: "A running total that adds volume on up closes and takes it off on down ones; it often turns before the price.",
            },
            {
                study: "mfi",
                label: "MFI",
                name: `Money flow index (${P.mfi})`,
                about: `RSI weighted by volume, 0 to 100: over ${STOCHASTIC_BANDS[1]} overbought, under ${STOCHASTIC_BANDS[0]} oversold.`,
            },
            {
                study: "cmf",
                label: "CMF",
                name: `Chaikin money flow (${P.cmf})`,
                about: `Volume weighted by where each close sits in its bar's range, over ${P.cmf} bars: above 0 buying pressure, below selling.`,
            },
            {
                study: "ad",
                label: "A/D",
                name: "Accumulation/distribution",
                about: "A running total of that weighted volume: rising while the price falls can mean buying underneath.",
            },
        ],
    },
];

const TABLES: readonly Study[] = ["history", "seasonality"]; // under the chart, not defaults

// Drawn in their own panes under the price chart, in this order; the rest draw on it, except the tables (History and
// Seasonality).
export const PANE_STUDIES: readonly PaneStudy[] = [
    "adx",
    "rsi",
    "macd",
    "stochastic",
    "roc",
    "rs",
    "williams",
    "cci",
    "atr",
    "volatility",
    "drawdown",
    "obv",
    "mfi",
    "cmf",
    "ad",
];

// The groups as Settings offers them as defaults (the chart style and indicators, not the tables), and flat.
export const INDICATOR_GROUPS: readonly StudyGroup[] = STUDY_GROUPS.map((g) => ({
    ...g,
    studies: g.studies.filter((i) => !TABLES.includes(i.study)),
}));

export const INDICATORS: readonly [Study, string][] = INDICATOR_GROUPS.flatMap((g) =>
    g.studies.map((i): [Study, string] => [i.study, i.label])
);
