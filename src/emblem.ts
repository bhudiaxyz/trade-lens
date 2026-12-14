// The Trade Lens emblem (public/icon.svg without its tile): a lens over three candlesticks in an uptrend, coloured
// by the theme's variables, and the wordmark built from it.

import { el, svg } from "./common/dom";

let clipIds = 0;

function candle(x: number, wick: [number, number], body: [number, number], dir: "up" | "down"): SVGGElement {
    return svg(
        "g",
        { class: dir },
        svg("line", { x1: x, y1: wick[0], x2: x, y2: wick[1] }),
        svg("rect", { x: x - 2, y: body[0], width: 4, height: body[1] - body[0], rx: 0.8 })
    );
}

export function emblem(): SVGSVGElement {
    const clip = `emblem-lens-${++clipIds}`; // ids must be unique per document
    return svg(
        "svg",
        { class: "emblem", viewBox: "6 6 52 52", "aria-hidden": "true" },
        svg("defs", {}, svg("clipPath", { id: clip }, svg("circle", { cx: 27, cy: 27, r: 15.5 }))),
        svg("circle", { class: "glass", cx: 27, cy: 27, r: 16 }),
        svg(
            "g",
            { "clip-path": `url(#${clip})` },
            candle(17.5, [25, 39], [28, 36], "up"),
            candle(25.5, [21, 34], [24, 31], "down"),
            candle(33.5, [13, 30], [16, 27], "up")
        ),
        svg("circle", { class: "ring", cx: 27, cy: 27, r: 18 }),
        svg("line", { class: "handle", x1: 40.5, y1: 40.5, x2: 54, y2: 54 })
    );
}

export function wordmark<K extends "h1" | "span">(tag: K): HTMLElementTagNameMap[K] {
    return el(tag, { class: "wordmark" }, emblem(), "Trade Lens");
}
