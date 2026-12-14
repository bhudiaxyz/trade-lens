// The Heatmap view: a tile per instrument, tinted by its move over a chosen period.

import { clamp } from "../../lib/math";
import type { InstrumentSummary } from "../../data/watchlists";
import { el, toggles } from "../../components/dom";
import { direction, percent } from "../../lib/format";
import { type Column, COLUMNS, HEAT_RANGE, openButton, type RowStat, value } from "./shared";

const HEAT_MIN = 8; // a tile's tint, in percent of its colour, for the smallest move

// The move a heatmap tile shows at full strength, per period: a day's moves are smaller than a year's.
const HEAT_FULL: Record<Column, number> = { "1d": 0.03, "1w": 0.06, "1m": 0.1, "3m": 0.2, ytd: 0.3, "1y": 0.4 };

let heatOn: Column = "1d"; // for the session, across lists

// A tile per instrument, tinted green or red by its move over the chosen period, the biggest gains first.
export function heatmap(stats: RowStat[], open: (item: InstrumentSummary) => void, ready: boolean): HTMLElement {
    const tiles = el("div", { class: "heatmap" });
    const draw = () => {
        const sorted = [...stats].sort((a, b) => (value(b, heatOn) ?? -Infinity) - (value(a, heatOn) ?? -Infinity));
        tiles.replaceChildren(
            ...sorted.map((s) => {
                const v = heatOn === "1d" || ready ? value(s, heatOn) : null;
                const strength = v == null ? 0 : clamp(Math.abs(v) / HEAT_FULL[heatOn], 0, 1);
                const tile = openButton(
                    s.item,
                    open,
                    `heat-tile ${direction(1, v == null ? 1 : 1 + v)}`,
                    el("span", { class: "symbol" }, s.item.symbol),
                    el("span", { class: "pct" }, v == null ? "—" : percent(v))
                );
                tile.style.setProperty("--heat", `${HEAT_MIN + strength * HEAT_RANGE}%`);
                tile.title = s.item.name;
                return tile;
            })
        );
    };
    const periods = toggles(
        "Heatmap period",
        COLUMNS,
        (c) => c === heatOn,
        (c) => {
            heatOn = c;
            draw();
        }
    );
    periods.group.classList.add("small");
    draw();
    return el("div", {}, periods.group, tiles);
}
