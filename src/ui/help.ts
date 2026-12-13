// The Help button (a question mark beside the cog) and its dialog: the keyboard shortcuts, and what the mouse does on
// the chart. The keys themselves are handled where they act (watchlists.ts, instrument.ts, choice-menu.ts).

import { RANGE_LABELS } from "./chart-options";
import { closeOnBackdrop } from "./dialog";
import { button, el, svg } from "./dom";

// Groups of [keys, what they do]; keys sit at even places, the words joining them ("or", "to") at odd ones.
const SHORTCUTS: [string, [string[], string][]][] = [
    [
        "Anywhere",
        [
            [["/"], "Search for an instrument"],
            [["j", "or", "k"], "Next or previous instrument in the list"],
            [["Esc"], "Close a dialog or menu"],
        ],
    ],
    [
        "On an instrument's chart",
        [
            [["1", "to", "9", "then", "0"], `Range: ${RANGE_LABELS.map(([, label]) => label).join(", ")}`],
            [["c"], "Candles on or off"],
        ],
    ],
    [
        "In a menu, such as Compare with",
        [
            [["↑", "or", "↓"], "Move through the choices"],
            [["Enter"], "Pick the highlighted choice"],
            [["a–z"], "Start typing to search"],
        ],
    ],
    [
        "With a mouse, on the chart",
        [
            [["Hover"], "The price level at the pointer, and how far it is from the latest close"],
            [["Drag"], "Measure the move, bars and days between two points"],
        ],
    ],
];

// A question mark in a ring, drawn in currentColor on the cog's 24-unit grid.
function helpIcon(): SVGSVGElement {
    return svg(
        "svg",
        { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" },
        svg("circle", { cx: 12, cy: 12, r: 9.5 }),
        svg("path", { d: "M9.4 9.3a2.7 2.7 0 1 1 3.7 2.5c-.7.3-1.1.9-1.1 1.6v.6" }),
        svg("circle", { cx: 12, cy: 17, r: 0.4 })
    );
}

export function helpButton(): HTMLElement {
    const dialog = el("dialog", { class: "dialog help", "aria-labelledby": "help-title" });
    const heading = el("h2", { id: "help-title", tabindex: "-1" }, "Keyboard shortcuts");
    const groups = SHORTCUTS.map(([title, rows]) =>
        el(
            "section",
            { class: "keys" },
            el("h3", {}, title),
            el(
                "dl",
                {},
                ...rows.map(([keys, what]) =>
                    el(
                        "div",
                        {},
                        el("dt", {}, ...keys.map((k, i) => (i % 2 ? ` ${k} ` : el("kbd", {}, k)))),
                        el("dd", {}, what)
                    )
                )
            )
        )
    );
    dialog.append(
        el(
            "div",
            { class: "page" },
            heading,
            el("p", { class: "message" }, "Keys work when you're not typing in a box."),
            ...groups,
            el(
                "div",
                { class: "dialog-actions" },
                button("Done", () => dialog.close(), "primary")
            )
        )
    );
    closeOnBackdrop(dialog);
    const open = el(
        "button",
        { type: "button", class: "quiet icon-button", "aria-haspopup": "dialog", "aria-label": "Help", title: "Help" },
        helpIcon()
    );
    open.addEventListener("click", () => {
        dialog.showModal();
        heading.focus();
    });
    return el("span", { class: "help-slot" }, open, dialog);
}
