// What a price chart can show: its ranges and its studies (indicators and the history table), with their labels.
// Shared by the instrument panel, the charts and Settings.

import type { Range } from "../data/market";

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
    | "log"
    | "ma"
    | "bollinger"
    | "levels"
    | "volume"
    | "signals"
    | "events"
    | "rsi"
    | "macd"
    | "volatility"
    | "drawdown"
    | "history"
    | "seasonality";

export type PaneStudy = Extract<Study, "rsi" | "macd" | "volatility" | "drawdown">;

export const STUDY_LABELS: readonly [Study, string][] = [
    ["candles", "Candles"],
    ["log", "Log scale"],
    ["ma", "Moving averages"],
    ["bollinger", "Bollinger Bands"],
    ["levels", "Support & resistance"],
    ["volume", "Volume"],
    ["signals", "Signals"],
    ["events", "Dividends"],
    ["rsi", "RSI"],
    ["macd", "MACD"],
    ["volatility", "Volatility"],
    ["drawdown", "Drawdown"],
    ["history", "History"],
    ["seasonality", "Seasonality"],
];

// Drawn in their own panes under the price chart, in this order; the rest draw on it, except the tables (History and
// Seasonality).
export const PANE_STUDIES: readonly PaneStudy[] = ["rsi", "macd", "volatility", "drawdown"];

// Studies Settings offers as defaults: the chart style and indicators, not the tables.
export const INDICATORS = STUDY_LABELS.filter(([s]) => s !== "history" && s !== "seasonality");
