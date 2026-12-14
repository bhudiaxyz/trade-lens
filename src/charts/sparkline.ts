// The small graphics of a watchlist row: today's sparkline and the move badge (also used by the instrument panel).

import { invLerp, lerp } from "../lib/math";
import type { Series } from "../data/market";
import { el, svg } from "../components/dom";
import type { Direction } from "../lib/format";
import { fade } from "./shared";
import { points } from "../analysis/bars";

const W = 120;
const H = 40;
const PAD = 3; // room for the end dot

// A day's prices as a small line with a faded fill, the previous close dotted, and a dot on the last price.
export function sparkline(series: Series, previousClose: number | null, dir: Direction): SVGSVGElement {
    const root = svg("svg", { class: `spark ${dir}`, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    const pts = points(series);
    if (pts.length < 2) return root;

    const values = pts.map((p) => p.c).concat(previousClose ?? []);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const y = (v: number) => lerp(H - PAD, PAD, hi === lo ? 0.5 : invLerp(lo, hi, v));
    const x = (i: number) => lerp(0, W - PAD, i / (pts.length - 1));

    const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.c).toFixed(1)}`).join(" ");
    const [defs, fill] = fade(dir);
    root.append(
        defs,
        svg("polygon", { class: "area", points: `0,${H} ${line} ${x(pts.length - 1).toFixed(1)},${H}`, fill })
    );
    if (previousClose != null) {
        const py = y(previousClose).toFixed(1);
        root.append(svg("line", { class: "prev", x1: 0, y1: py, x2: W, y2: py }));
    }
    root.append(
        svg("polyline", { class: "line", points: line }),
        svg("circle", { class: "dot", cx: x(pts.length - 1), cy: y(pts[pts.length - 1].c), r: 2.6 })
    );
    return root;
}

// An arrow in a circle for up and down, a plain dot for flat.
export function moveBadge(dir: Direction): HTMLElement {
    const badge = el("span", { class: `badge ${dir}`, "aria-hidden": "true" });
    if (dir !== "flat") {
        const d = dir === "up" ? "M8 12V4M4.5 7.5 8 4l3.5 3.5" : "M8 4v8M4.5 8.5 8 12l3.5-3.5";
        badge.append(svg("svg", { viewBox: "0 0 16 16" }, svg("path", { d })));
    }
    return badge;
}
