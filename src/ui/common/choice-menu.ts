// A choice from a list, as a quiet button like Rename that opens the list in the app's own styling (a native
// <select> opens a list the browser draws, which no stylesheet reaches), with a box at the top that narrows it as
// you type. Typing on the button opens it with those letters. The box and list follow the ARIA combobox pattern;
// the arrow keys move through the matches and Enter picks one. A popover, so the browser closes it on Escape and on
// a click outside, and draws it above everything. It's placed by the button, and follows it as the page scrolls or the
// visible area changes. On a touchscreen, opening it doesn't focus the search box (the keyboard stays down until the
// box is tapped), and it never closes itself: the keyboard can cover the button, so the list then sits at the keyboard's
// edge. With a mouse, it closes once the button scrolls out of sight. Used by Compare with on the chart and the
// default comparison in Settings; styled by .choice-button and .choice-pop (src/styles/components.css).

import { clamp } from "../../core/math";
import { el, searchBox } from "./dom";

const GAP = 4; // px between the button and the list, and kept from the screen's edges

const LIST_MIN = 120; // px: the shortest the list gets, however little room there is

// `id` names the button; a label with id `${id}-label` must name the choice.
export function choiceMenu(
    id: string,
    onPick: (value: string) => void
): { button: HTMLButtonElement; pop: HTMLElement; setChoices: (choices: [string, string][], value: string) => void } {
    let choices: [string, string][] = [];
    let value = "";
    let visible: number[] = []; // indexes into choices that match the search
    let active = 0; // index into visible
    let listening: AbortController | null = null; // the window listeners of an open list
    let touch = false; // opened on a touchscreen (pointer: coarse)
    // A list removed from the page while open closes without a toggle event, so this also drops the listeners.
    const follow = () => {
        if (!pop.matches(":popover-open")) listening?.abort();
        else place();
    };
    const shown = el("span", { class: "choice-label" });
    const button = el(
        "button",
        {
            type: "button",
            class: "quiet choice-button",
            id,
            "aria-haspopup": "listbox",
            "aria-expanded": "false",
            "aria-controls": `${id}-pop`,
            "aria-labelledby": `${id}-label ${id}`,
        },
        shown,
        el("span", { class: "chevron", "aria-hidden": "true" }, "▾")
    );
    // type=text, not search: Escape in a search box clears it rather than closing the list.
    const query = el("input", {
        type: "text",
        role: "combobox",
        "aria-autocomplete": "list",
        "aria-expanded": "true",
        "aria-controls": `${id}-list`,
        "aria-labelledby": `${id}-label`,
        autocomplete: "off",
        spellcheck: "false",
        placeholder: "Search",
    });
    const list = el("ul", { id: `${id}-list`, role: "listbox", "aria-labelledby": `${id}-label` });
    const pop = el("div", { class: "choice-pop", id: `${id}-pop`, popover: "" }, searchBox(query), list);
    button.popoverTargetElement = pop;

    function move(i: number): void {
        active = clamp(i, 0, visible.length - 1);
        const options = [...list.querySelectorAll<HTMLElement>("[role=option]")];
        options.forEach((o, n) => o.classList.toggle("active", n === active));
        if (options[active]) query.setAttribute("aria-activedescendant", options[active].id);
        else query.removeAttribute("aria-activedescendant");
        // Scrolls the list only: scrollIntoView would scroll the page too when the list reaches past the screen.
        const o = options[active];
        if (!o) return;
        if (o.offsetTop < list.scrollTop) list.scrollTop = o.offsetTop;
        else if (o.offsetTop + o.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = o.offsetTop + o.offsetHeight - list.clientHeight;
    }
    // Under the button, or over it when there's more room above, within the visible area (which a phone's keyboard
    // shrinks: visualViewport, where there is one), with the button's edges held inside it; kept inside the window
    // sideways.
    function place(): void {
        const r = button.getBoundingClientRect();
        const top = visualViewport?.offsetTop ?? 0;
        const bottom = top + (visualViewport?.height ?? innerHeight);
        if (!touch && (r.bottom < top || r.top > bottom)) return pop.hidePopover();
        const [edgeTop, edgeBottom] = [clamp(r.top, top, bottom), clamp(r.bottom, top, bottom)];
        const below = bottom - edgeBottom - 2 * GAP;
        const above = edgeTop - top - 2 * GAP;
        const under = below >= above || below >= pop.offsetHeight;
        const chrome = pop.offsetHeight - list.offsetHeight; // the search box and padding
        list.style.maxHeight = `min(18rem, ${Math.max(LIST_MIN, (under ? below : above) - chrome)}px)`;
        pop.style.minWidth = `${r.width}px`;
        pop.style.top = under ? `${edgeBottom + GAP}px` : "";
        pop.style.bottom = under ? "" : `${innerHeight - edgeTop + GAP}px`;
        pop.style.left = `${clamp(r.left, GAP, innerWidth - pop.offsetWidth - GAP)}px`;
    }
    function filter(): void {
        const q = query.value.trim().toLowerCase();
        // Matches at a word's start first ("est" finds "America/New_York (EST/EDT)" before "America/Creston"), each
        // group in list order. rank: 0 a word's start, 1 inside a word, -1 no match.
        const wordStart = new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
        const rank = choices.map(([, text]) => {
            const t = text.toLowerCase();
            return !t.includes(q) ? -1 : wordStart.test(t) ? 0 : 1;
        });
        visible = choices.flatMap((_, i) => (rank[i] >= 0 ? [i] : [])).sort((a, b) => rank[a] - rank[b]);
        list.replaceChildren(
            ...visible.map((i) => {
                const [v, text] = choices[i];
                const option = el(
                    "li",
                    { id: `${id}-${i}`, role: "option", "aria-selected": String(v === value) },
                    text
                );
                option.addEventListener("click", () => pick(i));
                return option;
            })
        );
        if (!visible.length) list.append(el("li", { class: "none", role: "presentation" }, "No matches"));
        move(q ? 0 : Math.max(0, visible.indexOf(choices.findIndex(([v]) => v === value))));
    }
    function pick(i: number | undefined): void {
        pop.hidePopover();
        const next = i === undefined ? undefined : choices[i]?.[0];
        if (next === undefined || next === value) return;
        value = next;
        shown.textContent = choices[i ?? 0][1];
        onPick(value);
    }

    pop.addEventListener("toggle", (event) => {
        const open = (event as ToggleEvent).newState === "open";
        button.setAttribute("aria-expanded", String(open));
        listening?.abort();
        if (!open) {
            query.value = ""; // each opening starts with the whole list
            if (document.activeElement === document.body) button.focus(); // closed by a click on nothing focusable
            return;
        }
        filter();
        place();
        touch = matchMedia("(pointer: coarse)").matches;
        if (!touch) query.focus();
        // Only while open, so a menu needs no cleanup when its screen goes.
        listening = new AbortController();
        const { signal } = listening;
        addEventListener("scroll", follow, { capture: true, passive: true, signal });
        addEventListener("resize", follow, { signal });
        visualViewport?.addEventListener("resize", follow, { signal });
        visualViewport?.addEventListener("scroll", follow, { signal });
    });
    query.addEventListener("input", filter);
    query.addEventListener("keydown", (event) => {
        if (event.key === "Tab") return pop.hidePopover(); // focus goes back to the button, then on as usual
        if (event.key === "ArrowDown") move(active + 1);
        else if (event.key === "ArrowUp") move(active - 1);
        else if (event.key === "Enter") pick(visible[active]);
        else return;
        event.preventDefault();
    });
    button.addEventListener("keydown", (event) => {
        const letter = event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey;
        if (!letter && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        // A click opens the list through popovertarget, and its toggle event (which moves focus) comes a moment
        // later, so letters typed straight after a click still land here: add them to the search rather than lose them.
        if (!pop.matches(":popover-open")) pop.showPopover();
        if (letter) {
            query.value += event.key;
            filter();
        }
        query.focus();
    });

    return {
        button,
        pop,
        setChoices: (next, chosen) => {
            choices = next;
            value = chosen;
            shown.textContent = choices.find(([v]) => v === value)?.[1] ?? "";
        },
    };
}
