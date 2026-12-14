// The breadth line over a list's views: how many are up today and above their 50- and 200-day averages.

import { PERIODS, sma } from "../../analysis/indicators";
import type { RowStat } from "./shared";
import { type Point } from "../../analysis/bars";

const lastAbove = (pts: Point[], n: number): boolean | null => {
    const avg = sma(
        pts.map((p) => p.c),
        n
    ).at(-1);
    return avg == null ? null : pts[pts.length - 1].c > avg;
};

// "5 of 8 up today · 4 of 8 above their 50-day average · 3 of 7 above their 200-day": how broad the list's moves are.
export function breadth(stats: RowStat[]): string {
    const share = (flags: (boolean | null)[], what: string) => {
        const known = flags.filter((f) => f != null);
        return known.length ? `${known.filter(Boolean).length} of ${known.length} ${what}` : "";
    };
    return [
        share(
            stats.map((s) => (s.change == null ? null : s.change > 0)),
            "up today"
        ),
        share(
            stats.map((s) => (s.daily.length ? lastAbove(s.daily, PERIODS.smaSlow) : null)),
            `above their ${PERIODS.smaSlow}-day average`
        ),
        share(
            stats.map((s) => (s.daily.length ? lastAbove(s.daily, PERIODS.smaLong) : null)),
            `above their ${PERIODS.smaLong}-day`
        ),
    ]
        .filter(Boolean)
        .join(" · ");
}
