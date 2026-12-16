// DOM helpers used across the UI: el() and svg() element builders, the shared controls built from them (a button,
// a row of toggle buttons, a status line), and errorText() for user-facing messages. The other shared widgets have
// their own files: ask() in dialog.ts and choiceMenu() in choice-menu.ts.

import { clamp } from "../lib/math";

const SVG_NS = "http://www.w3.org/2000/svg";

const TINT_MAX = 62; // tint(): the tint at full strength, in percent of the element's colour

export const PHONE = "(max-width: 760px)"; // layout.css's phone layout, for matchMedia
type Attrs = Record<string, string>;

// Text goes in with textContent only, never as HTML.
export function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs: Attrs = {},
    ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    for (const child of children) node.append(typeof child === "string" ? document.createTextNode(child) : child);
    return node;
}

// The SVG counterpart of el(); attribute values may be numbers.
export function svg<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number> = {},
    ...children: (SVGElement | string)[]
): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
    node.append(...children);
    return node;
}

// A magnifying glass, marking a search: a row that opens one, or a search box.
export function searchIcon(): SVGSVGElement {
    return svg(
        "svg",
        { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" },
        svg("circle", { cx: 10.5, cy: 10.5, r: 6.5 }),
        svg("path", { d: "M15.3 15.3 20 20", "stroke-linecap": "round" })
    );
}

// A search box: the input with a magnifying glass inside its start, as every search field shows one, and × at its
// end while there's text, which clears it (firing input, so the search follows) and puts the caret back.
export function searchBox(input: HTMLInputElement): HTMLElement {
    const clear = el("button", { type: "button", class: "clear", "aria-label": "Clear search", hidden: "" }, "×");
    const sync = () => (clear.hidden = !input.value);
    input.addEventListener("input", sync);
    input.addEventListener("focus", sync); // code may set the value without an input event
    clear.addEventListener("click", () => {
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
    });
    return el("div", { class: "search-box" }, searchIcon(), input, clear);
}

// A type=button button. `cls` picks from the shared button styles (components.css): quiet, primary, small, danger,
// back; `attrs` adds any others (aria-label, title).
export function button(text: string, onClick: () => void, cls = "quiet", attrs: Attrs = {}): HTMLButtonElement {
    const b = el("button", { type: "button", class: cls, ...attrs }, text);
    b.addEventListener("click", onClick);
    return b;
}

// A section that folds under its title (the summary, which toggles it by click or keyboard): open or not, or open
// while its title is in a set it keeps up to date, for a fold that's rebuilt.
export function fold(title: string, open: boolean | Set<string>, ...content: Node[]): HTMLDetailsElement {
    const box = el("details", { class: "fold" }, el("summary", {}, title), ...content);
    if (typeof open === "boolean") box.open = open;
    else {
        box.open = open.has(title);
        box.addEventListener("toggle", () => (box.open ? open.add(title) : open.delete(title)));
    }
    return box;
}

// A polite live region for a screen's messages (loading, saved, errors).
// A removable chip for a .chips list: its content, then a × that calls onRemove, which `removeLabel` describes.
export function chip(
    attrs: Attrs,
    onRemove: () => void,
    removeLabel: string,
    ...content: (Node | string)[]
): HTMLLIElement {
    return el("li", attrs, ...content, button("×", onRemove, "quiet drop", { "aria-label": removeLabel }));
}

// Tints a heatmap tile or table cell by strength, 0 to 1, over a floor of `min` percent: its CSS mixes --heat
// percent of its colour in.
export function tint(node: HTMLElement, strength: number, min = 0): void {
    node.style.setProperty("--heat", `${min + clamp(strength, 0, 1) * TINT_MAX}%`);
}

export const statusLine = (): HTMLParagraphElement =>
    el("p", { class: "status", role: "status", "aria-live": "polite" });

// A row of toggle buttons (.toggles); `isOn` decides each one's aria-pressed, `sync` re-reads them all.
export function toggles<T>(
    label: string,
    items: readonly [T, string][],
    isOn: (value: T) => boolean,
    onClick: (value: T) => void
): { group: HTMLElement; sync: () => void } {
    const buttons = items.map(([value, text]) =>
        button(text, () => {
            onClick(value);
            sync();
        })
    );
    const sync = () => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(isOn(items[i][0]))));
    sync();
    return { group: el("div", { class: "toggles", role: "group", "aria-label": label }, ...buttons), sync };
}

// Search as you type over a list: each item shows while its `words` contain the query (case aside), with the first
// match in its `name` (whose text is `text`) marked. Returns the status line that says when nothing matches.
export function searchFilter(
    input: HTMLInputElement,
    items: { row: HTMLElement; name: HTMLElement; text: string; words: string }[]
): HTMLElement {
    const status = el("p", { class: "hint", role: "status", "aria-live": "polite" });
    input.addEventListener("input", () => {
        const q = input.value.trim().toLowerCase();
        for (const it of items) {
            it.row.hidden = !it.words.includes(q);
            const at = q ? it.text.toLowerCase().indexOf(q) : -1;
            it.name.replaceChildren(
                ...(at < 0
                    ? [it.text]
                    : [
                          it.text.slice(0, at),
                          el("mark", {}, it.text.slice(at, at + q.length)),
                          it.text.slice(at + q.length),
                      ])
            );
        }
        status.textContent = items.some((it) => !it.row.hidden) ? "" : `Nothing matches “${input.value.trim()}”.`;
    });
    return status;
}

// Whether a key went to a text field, where it's typing rather than a shortcut.
export function typing(event: KeyboardEvent): boolean {
    return event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]") != null;
}

export function errorText(error: unknown): string {
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
        // 42501: a row-level security or privilege refusal from db/schema.sql's policies.
        if ("code" in error && error.code === "42501") return "You're not allowed to do that.";
        return error.message;
    }
    return String(error);
}
