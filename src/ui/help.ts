// The Help button (a question mark beside the cog) and its dialog, a menu of two pages like Settings: the keyboard
// shortcuts (and what the mouse does on the chart), and the chart's indicators, a page per group (common/chart-options.ts)
// or found by name, each saying what it shows. The keys themselves are handled where they act (watchlists.ts,
// instrument/panel.ts, common/choice-menu.ts).

import { RANGE_LABELS, STUDY_GROUPS, type StudyInfo } from "./common/chart-options";
import { menuItem, page, pagedDialog } from "./common/dialog";
import { el, searchFilter, svg } from "./common/dom";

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

// An indicator's full name (with its toggle's label where that differs), and what it shows; `name` holds the name
// for the search to mark.
function about(info: StudyInfo, group?: string): { row: HTMLElement; name: HTMLElement; text: string } {
    const text =
        info.label === info.name || info.name.startsWith(info.label) ? info.name : `${info.name} (${info.label})`;
    const name = el("span", {}, text);
    const row = el(
        "div",
        {},
        el("dt", {}, name, ...(group ? [el("span", { class: "group" }, ` · ${group}`)] : [])),
        el("dd", {}, info.about)
    );
    return { row, name, text };
}

export function helpButton(): HTMLElement {
    const { dialog, add, show, close } = pagedDialog("help");
    const keys = menuItem("Keyboard shortcuts");
    keys.value.textContent = "Keys and mouse";
    const indicators = menuItem("Chart indicators");
    indicators.value.textContent = "What each shows";
    // What the strip of index quotes across the top (ui/ticker.ts) shows, before the menu.
    const strip = el(
        "section",
        { class: "strip-help", "aria-labelledby": "help-strip" },
        el("h3", { id: "help-strip" }, "Market indices"),
        el(
            "p",
            { class: "message" },
            "The major market indices at a glance, refreshed every minute: each one's level and today's move, green up and red down. The dot before it is filled while its market is open and hollow while it's closed. It scrolls sideways when there are more than fit."
        )
    );
    const menu = page(
        "help-title",
        "Help",
        null,
        close,
        strip,
        el("div", { class: "menu" }, keys.button, indicators.button)
    );
    const toMenu = (from: HTMLElement): [string, () => void] => ["Help", () => show(menu, from)];

    const shortcutGroups = SHORTCUTS.map(([title, rows]) =>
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
    const keysPage = page(
        "help-keys",
        "Keyboard shortcuts",
        toMenu(keys.button),
        close,
        el("p", { class: "message" }, "Keys work when you're not typing in a box."),
        ...shortcutGroups
    );

    // The indicators: a search page over them all, then a page per group.
    const toIndicators = (from: HTMLElement): [string, () => void] => [
        "Chart indicators",
        () => show(indicatorsPage, from),
    ];
    const groups = STUDY_GROUPS.map((g, k) => {
        const item = menuItem(g.title);
        item.value.textContent = g.studies.map((i) => i.label).join(", ");
        const groupPage = page(
            `help-group-${k}`,
            g.title,
            toIndicators(item.button),
            close,
            el("p", { class: "message" }, g.about),
            el("dl", { class: "about" }, ...g.studies.map((i) => about(i).row))
        );
        item.button.addEventListener("click", () => show(groupPage));
        return { item, groupPage };
    });
    const find = el("input", {
        type: "search",
        id: "help-find",
        autocomplete: "off",
        placeholder: "RSI, money flow, trend…",
    });
    const found = STUDY_GROUPS.flatMap((g) =>
        g.studies.map((i) => ({
            ...about(i, g.title),
            words: `${i.label} ${i.name} ${g.title} ${i.about}`.toLowerCase(),
        }))
    );
    const noMatch = searchFilter(find, found);
    const search = menuItem("Search indicators");
    search.value.textContent = "By name or use";
    const searchPage = page(
        "help-find-title",
        "Search indicators",
        toIndicators(search.button),
        close,
        el("div", { class: "field" }, el("label", { for: "help-find" }, "Indicator name or word"), find),
        el("dl", { class: "about" }, ...found.map((f) => f.row)),
        noMatch
    );
    search.button.addEventListener("click", () => show(searchPage, find));
    const indicatorsPage = page(
        "help-indicators",
        "Chart indicators",
        toMenu(indicators.button),
        close,
        el("p", { class: "message" }, "Switch them on under a chart, or set the defaults in Settings > Charts."),
        el("div", { class: "menu" }, search.button, ...groups.map(({ item }) => item.button))
    );

    keys.button.addEventListener("click", () => show(keysPage));
    indicators.button.addEventListener("click", () => show(indicatorsPage));
    add(menu, keysPage, indicatorsPage, searchPage, ...groups.map(({ groupPage }) => groupPage));

    const open = el(
        "button",
        { type: "button", class: "quiet icon-button", "aria-haspopup": "dialog", "aria-label": "Help", title: "Help" },
        helpIcon()
    );
    open.addEventListener("click", () => {
        dialog.showModal();
        show(menu, keys.button);
    });
    return el("span", { class: "help-slot" }, open, dialog);
}
