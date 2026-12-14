// Backtest: what trading each kind of signal on the chart would have returned over its bars, long only.

import type { Signal, SignalKind } from "./signals";

export const TRADE_COST = 0.001; // a backtest's cost each way (buying, selling), as a share of the price: 0.1%

// A backtest's result for one kind of signal; shares, not percents. exposure: the share of bars holding.
export type Backtest = {
    kind: SignalKind;
    trades: number;
    hit: number;
    average: number;
    total: number;
    drawdown: number;
    exposure: number;
};

// For each kind of signal: buy at the open after an up signal, sell at the open after the next down one (a position
// still open is valued at the last close), long only, one position at a time, `cost` each way. Over these bars only,
// with no slippage or dividends, so it's a rough record, not a forecast.
export function backtest(found: Signal[], opens: number[], closes: number[], cost: number = TRADE_COST): Backtest[] {
    const kinds = [...new Set(found.filter((s) => s.dir === "up").map((s) => s.kind))];
    return kinds.flatMap((kind) => {
        const at = (dir: Signal["dir"]) =>
            new Set(found.filter((s) => s.kind === kind && s.dir === dir).map((s) => s.i + 1));
        const [buys, sells] = [at("up"), at("down")];
        const trades: number[] = [];
        let [equity, peak, drawdown, held, trade] = [1, 1, 0, 0, 0]; // trade: the open position's growth, 0 if none
        const grow = (g: number) => {
            trade *= g;
            equity *= g;
        };
        for (let j = 1; j < closes.length; j++) {
            if (trade && sells.has(j)) {
                grow((opens[j] / closes[j - 1]) * (1 - cost));
                trades.push(trade - 1);
                trade = 0;
            } else if (trade) {
                grow(closes[j] / closes[j - 1]);
                held++;
            }
            if (!trade && buys.has(j)) {
                trade = 1;
                grow((closes[j] / opens[j]) * (1 - cost));
                held++;
            }
            peak = Math.max(peak, equity);
            drawdown = Math.min(drawdown, equity / peak - 1);
        }
        if (trade) trades.push(trade - 1);
        if (!trades.length) return [];
        return [
            {
                kind,
                trades: trades.length,
                hit: trades.filter((t) => t > 0).length / trades.length,
                average: trades.reduce((a, t) => a + t, 0) / trades.length,
                total: equity - 1,
                drawdown,
                exposure: held / closes.length,
            },
        ];
    });
}
