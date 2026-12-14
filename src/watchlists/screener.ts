// The screener's screens and the scan behind them: which of a set of instruments had a signal in their last few
// daily bars, sit near a 52-week high or low, or lead on relative strength. The screener's view
// (screener-view.ts) fetches the bars, shows the hits as quote rows and the screens as toggles.

import type { Priced } from "../data/market";
import type { InstrumentSummary } from "../data/watchlists";
import { SIGNAL_NAMES, type SignalKind } from "../analysis/signals";
import { recentSignals, strength } from "../lists/quote-rows";

export const NEAR_52W = 0.02; // "near a 52-week high or low": within this share of it

export const LEADER_SHARE = 0.25; // the leaders: this top share by relative strength, if ahead of the benchmark

// What the screener can pick out: the signal kinds, prices near their 52-week extremes, and the strongest.
export type Screen = SignalKind | "high" | "low" | "leader";

export const SCREENS: readonly [Screen, string][] = [
    ...SIGNAL_NAMES,
    ["high", "Near 52-week high"],
    ["low", "Near 52-week low"],
    ["leader", "Leaders"],
];

export const screensOn = new Set<Screen>(); // for the session; none on shows every hit

// Each of `items` that hits a screen, with the screens it hits, the latest signal first; `daily` holds their daily
// bars in the same order, then the benchmark's when there is one.
export function scan(
    items: InstrumentSummary[],
    daily: (Priced | null)[],
    bench: InstrumentSummary | null
): { order: InstrumentSummary[]; hits: Map<number, Set<Screen>> } {
    const benchPts = bench ? recentSignals(daily[items.length]).pts : [];
    const rs = items.map((item, n) => {
        const pts = recentSignals(daily[n]).pts;
        return bench && item.id !== bench.id && pts.length > 1 && benchPts.length > 1 ? strength(pts, benchPts) : null;
    });
    const ranked = rs.filter((r): r is number => r != null).sort((a, b) => b - a);
    const cut = ranked[Math.max(0, Math.ceil(ranked.length * LEADER_SHARE) - 1)];
    const hits = new Map<number, Set<Screen>>();
    const latest = items.flatMap((item, n) => {
        const { pts, recent } = recentSignals(daily[n]);
        const q = daily[n]?.quote;
        const found = new Set<Screen>(recent.map((s) => s.kind));
        if (q?.price != null && q.fiftyTwoWeekHigh && q.price >= q.fiftyTwoWeekHigh * (1 - NEAR_52W)) found.add("high");
        if (q?.price != null && q.fiftyTwoWeekLow && q.price <= q.fiftyTwoWeekLow * (1 + NEAR_52W)) found.add("low");
        const r = rs[n];
        if (r != null && cut != null && r > 0 && r >= cut) found.add("leader");
        if (!found.size) return [];
        hits.set(item.id, found);
        return [{ item, t: recent.length ? pts[recent[recent.length - 1].i].t : 0 }];
    });
    return { order: latest.sort((a, b) => b.t - a.t).map((x) => x.item), hits };
}
