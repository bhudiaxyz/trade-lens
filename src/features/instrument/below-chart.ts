// The studies shown as tables under the chart: the signals' track record and backtest, and seasonality (from the
// long history in monthly bars, fetched the first time it's on).

import type { Client } from "../../data/supabase";
import { getQuotes } from "../../data/market";
import type { InstrumentSummary } from "../../data/watchlists";
import { backtest } from "../../analysis/backtest";
import { type Point, points } from "../../analysis/bars";
import { AHEAD_BARS, type Month, seasonality, trackRecord } from "../../analysis/performance";
import type { Signal } from "../../analysis/signals";
import { el } from "../../components/dom";
import { backtestTable, seasonTable, trackTable } from "./tables";

export function signalTables(found: Signal[], pts: Point[]): Node[] {
    const closes = pts.map((p) => p.c);
    return [
        el("h3", {}, "Signal track record"),
        trackTable(trackRecord(found, closes), AHEAD_BARS),
        el("h3", {}, "Signal backtest"),
        backtestTable(
            backtest(
                found,
                pts.map((p) => p.o),
                closes
            ),
            pts.length ? pts[pts.length - 1].c / pts[0].c - 1 : 0
        ),
    ];
}

// What the seasonality section shows: nothing while it's off; the first time it's on, a loading line until the
// monthly bars come, then `ready` (unless `signal` has aborted) so the panel draws it again.
export function seasonSection(
    db: Client,
    instrument: InstrumentSummary,
    signal: AbortSignal,
    ready: () => void
): (on: boolean) => Node[] {
    let season: Month[] | null = null;
    let asked = false;
    return (on) => {
        if (!on) return [];
        if (!asked) {
            asked = true;
            getQuotes(db, [instrument], "max")
                .then(([m]) => {
                    const pts = m ? points(m.series) : [];
                    season = seasonality(
                        pts.map((p) => p.t),
                        pts.map((p) => p.c)
                    );
                })
                .catch(() => (season = []))
                .finally(() => !signal.aborted && ready());
        }
        return season
            ? [el("h3", {}, "Seasonality"), seasonTable(season)]
            : [el("p", { class: "hint" }, "Loading monthly prices…")];
    };
}
