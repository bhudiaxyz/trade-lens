// The comparison picker: a searchable menu of instruments to compare with (choiceMenu) and the picked ones as chips,
// each keyed by its chart line's colour, with × to take it off; at most COMPARE_CLASSES.length. Shared by the
// chart's Compare with row and Settings' default comparisons.

import type { InstrumentSummary } from "../../data/watchlists";
import { COMPARE_CLASSES } from "../../config/chart-options";
import { choiceMenu } from "../../components/choice-menu";
import { button, el } from "../../components/dom";

// `id` names the menu's button, as choiceMenu() needs (a label with id `${id}-label`). `onChange` gets the picks,
// in order, after each add or removal; `set` replaces what can be picked and what is.
export function comparePicker(
    id: string,
    onChange: (picked: InstrumentSummary[]) => void
): {
    button: HTMLButtonElement;
    pop: HTMLElement;
    chips: HTMLElement;
    set: (candidates: InstrumentSummary[], picked: InstrumentSummary[]) => void;
} {
    let candidates: InstrumentSummary[] = [];
    let picked: InstrumentSummary[] = [];
    const full = () => picked.length >= COMPARE_CLASSES.length;
    const menu = choiceMenu(id, (value) => {
        const pick = candidates.find((i) => String(i.id) === value);
        if (!pick || full() || picked.some((p) => p.id === pick.id)) return;
        picked = [...picked, pick];
        sync();
        onChange(picked);
    });
    const chips = el("ul", { class: "compare-chips", "aria-label": "Compared with" });
    function sync(): void {
        const open = candidates.filter((i) => !picked.some((p) => p.id === i.id));
        menu.setChoices(
            [
                ["", picked.length ? "Add…" : "None"],
                ...open.map((i): [string, string] => [String(i.id), `${i.name} (${i.symbol})`]),
            ],
            ""
        );
        menu.button.disabled = full();
        chips.replaceChildren(
            ...picked.map((c, k) =>
                el(
                    "li",
                    { class: COMPARE_CLASSES[k] },
                    el("span", { class: "key", "aria-hidden": "true" }),
                    c.symbol,
                    button(
                        "×",
                        () => {
                            picked = picked.filter((x) => x !== c);
                            sync();
                            onChange(picked);
                            menu.button.focus();
                        },
                        "quiet drop",
                        { "aria-label": `Stop comparing with ${c.symbol}` }
                    )
                )
            )
        );
    }
    sync();
    return {
        button: menu.button,
        pop: menu.pop,
        chips,
        set: (c, p) => {
            candidates = c;
            picked = p.slice(0, COMPARE_CLASSES.length);
            sync();
        },
    };
}
