// The price chart's mouse-only extras (touch keeps its drag for the hover readout): a tag on the price axis at the
// pointer's height, and a drag across the plot that shades the bars between, labels the move and draws its
// Fibonacci retracements. A click without a drag clears the shading.

import { clamp, invLerp } from "../../core/math";
import { svg } from "../common/dom";
import type { Direction } from "../common/format";
import { LEFT, RIGHT, TOP, W } from "./shared";

const TAG_H = 18; // the price axis tag's height

const FIB = [0.382, 0.5, 0.618]; // the retracements drawn across a dragged move, as shares of it

// `tag` gives the tag's text for a price (the price there and its gap to the latest close); `measure` the dragged
// bars' [direction, text]; `close` and `y` place the retracements.
export function pointerTools(
    root: SVGSVGElement,
    o: {
        n: number;
        height: number; // the chart's viewBox height
        x: (i: number) => number;
        y: (v: number) => number;
        plotB: number;
        close: (i: number) => number;
        valueAt: (sy: number) => number;
        tag: (v: number) => string;
        measure: (a: number, b: number) => [Direction, string];
    }
): void {
    const tagBox = svg("rect", { class: "y-tag", x: 0, width: LEFT - 2, height: TAG_H, rx: 3 });
    const tagText = svg("text", { class: "y-tag-label", x: LEFT - 6, "text-anchor": "end" });
    const tag = svg("g", { visibility: "hidden", "aria-hidden": "true" }, tagBox, tagText);
    const band = svg("rect", { class: "measure", y: TOP, height: o.plotB - TOP });
    const bandText = svg("text", { class: "measure-label", y: TOP + 14, "text-anchor": "middle" });
    const fibs = FIB.map((r) => ({
        r,
        line: svg("line", { class: "fib" }),
        label: svg("text", { class: "fib-label" }, `${(r * 100).toFixed(1).replace(/\.0$/, "")}%`),
    }));
    const shade = svg(
        "g",
        { visibility: "hidden", "aria-hidden": "true" },
        band,
        bandText,
        ...fibs.flatMap((f) => [f.line, f.label])
    );
    root.append(shade, tag);
    let from: number | null = null;

    // The pointer in viewBox units; the viewBox keeps the aspect, so each axis scales alone.
    const at = (e: PointerEvent) => {
        const box = root.getBoundingClientRect();
        return { sx: ((e.clientX - box.left) / box.width) * W, sy: ((e.clientY - box.top) / box.height) * o.height };
    };
    const bar = (sx: number) => clamp(Math.round(invLerp(LEFT, W - RIGHT, sx) * (o.n - 1)), 0, o.n - 1);

    root.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        const { sx, sy } = at(e);
        if (sy < TOP || sy > o.plotB) tag.setAttribute("visibility", "hidden");
        else {
            tagBox.setAttribute("y", String(sy - TAG_H / 2));
            tagText.setAttribute("y", String(sy + 4));
            tagText.textContent = o.tag(o.valueAt(sy));
            tag.setAttribute("visibility", "visible");
        }
        if (from == null || !(e.buttons & 1)) return;
        const [a, b] = [Math.min(from, bar(sx)), Math.max(from, bar(sx))];
        if (a === b) return shade.setAttribute("visibility", "hidden");
        const [dir, text] = o.measure(a, b);
        const [xa, xb] = [o.x(a), o.x(b)];
        band.setAttribute("x", String(xa));
        band.setAttribute("width", String(xb - xa));
        bandText.setAttribute("x", String((xa + xb) / 2));
        bandText.setAttribute("class", `measure-label ${dir}`);
        bandText.textContent = text;
        // Retracements of the move from the close at `a` to the close at `b`, back towards the start.
        const [pa, pb] = [o.close(a), o.close(b)];
        for (const f of fibs) {
            const fy = o.y(pb - (pb - pa) * f.r);
            f.line.setAttribute("x1", String(xa));
            f.line.setAttribute("x2", String(xb));
            f.line.setAttribute("y1", String(fy));
            f.line.setAttribute("y2", String(fy));
            f.label.setAttribute("x", String(xa + 4));
            f.label.setAttribute("y", String(fy - 3));
        }
        shade.setAttribute("visibility", "visible");
    });
    root.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        from = bar(at(e).sx);
        shade.setAttribute("visibility", "hidden");
        root.setPointerCapture(e.pointerId);
    });
    root.addEventListener("pointerup", () => (from = null));
    root.addEventListener("pointerleave", () => tag.setAttribute("visibility", "hidden"));
}
