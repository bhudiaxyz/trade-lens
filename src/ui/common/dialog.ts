// Trade Lens dialogs: ask() for confirmations and short forms, and the pieces of a dialog of pages (Settings, Help):
// the pages, their menu rows, a search page and the backdrop-click rule.

import { button, el, searchFilter, svg } from "./dom";

export type Field = { label: string; value: string; maxlength?: number; autocomplete?: string };

export type Page = { section: HTMLElement; heading: HTMLElement };

// A click on the backdrop counts as Cancel. It lands on the dialog element itself, as does one in the dialog's own
// padding, so check that it fell outside the box.
export function closeOnBackdrop(dialog: HTMLDialogElement): void {
    dialog.addEventListener("click", (event) => {
        if (event.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        const inside =
            event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
        if (!inside) dialog.close();
    });
}

// One page of a paged dialog: a link back (`back`: the page's title and how to go there; none on the first page), its
// heading, its content and Done.
export function page(
    id: string,
    title: string,
    back: [string, () => void] | null,
    done: () => void,
    ...content: Node[]
): Page {
    const heading = el("h2", { id, tabindex: "-1" }, title);
    const head = el("div", { class: "page-head" });
    if (back) head.append(button(`← ${back[0]}`, back[1], "quiet back"));
    head.append(heading);
    const section = el(
        "section",
        { class: "page", "aria-labelledby": id },
        head,
        ...content,
        el("div", { class: "dialog-actions" }, button("Done", done, "primary"))
    );
    return { section, heading };
}

// A magnifying glass, marking a row that opens a search.
function searchIcon(): SVGSVGElement {
    return svg(
        "svg",
        { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" },
        svg("circle", { cx: 10.5, cy: 10.5, r: 6.5 }),
        svg("path", { d: "M15.3 15.3 20 20", "stroke-linecap": "round" })
    );
}

// A menu row: what it's for (after `icon`, if any), its current value, and an arrow to its page.
export function menuItem(label: string, icon?: SVGSVGElement): { button: HTMLButtonElement; value: HTMLElement } {
    const value = el("span", { class: "value" });
    const button = el(
        "button",
        { type: "button", class: "menu-item" },
        el("span", { class: "label" }, ...(icon ? [icon] : []), label),
        value,
        el("span", { class: "chevron", "aria-hidden": "true" }, "›")
    );
    return { button, value };
}

// A menu row and the page it opens, which searches `items` as you type (searchFilter()); `list` lays out their rows,
// `value` is the row's hint and `label` the field's. The field's id is `id`, the page heading's `${id}-title`.
export function searchPage(o: {
    id: string;
    title: string;
    value: string;
    label: string;
    back: (from: HTMLElement) => [string, () => void];
    done: () => void;
    show: (target: Page, focus?: HTMLElement) => void;
    items: Parameters<typeof searchFilter>[1];
    list: (rows: HTMLElement[]) => HTMLElement;
}): { item: HTMLButtonElement; page: Page } {
    const find = el("input", { type: "search", id: o.id, autocomplete: "off", placeholder: "RSI, money flow, trend…" });
    const noMatch = searchFilter(find, o.items);
    const item = menuItem(o.title, searchIcon());
    item.value.textContent = o.value;
    const target = page(
        `${o.id}-title`,
        o.title,
        o.back(item.button),
        o.done,
        el("div", { class: "field" }, el("label", { for: o.id }, o.label), find),
        o.list(o.items.map((it) => it.row)),
        noMatch
    );
    item.button.addEventListener("click", () => o.show(target, find));
    return { item: item.button, page: target };
}

// A native <dialog> of pages, one shown at a time, back on the first (the menu) whenever it closes. showModal()
// traps focus, closes on Escape and returns focus to the button that opened it. `show` focuses the page's heading
// (or `focus`), so keyboards and screen readers start there.
export function pagedDialog(cls: string): {
    dialog: HTMLDialogElement;
    add: (...pages: Page[]) => void;
    show: (target: Page, focus?: HTMLElement) => void;
    close: () => void;
} {
    const dialog = el("dialog", { class: `dialog ${cls}` });
    const pages: Page[] = [];
    const reset = () => pages.forEach((p, i) => (p.section.hidden = i > 0));
    const show = (target: Page, focus: HTMLElement = target.heading) => {
        for (const p of pages) p.section.hidden = p !== target;
        dialog.setAttribute("aria-labelledby", target.heading.id);
        focus.focus();
    };
    const add = (...more: Page[]) => {
        pages.push(...more);
        dialog.append(...more.map((p) => p.section));
        reset();
    };
    dialog.addEventListener("close", reset);
    closeOnBackdrop(dialog);
    return { dialog, add, show, close: () => dialog.close() };
}

// A Trade Lens dialog in place of the browser's confirm() and prompt(): a title, an optional message, any text
// fields (each required), Cancel and an action button. Resolves to the fields' trimmed values, in order ([] without
// fields), when the action is chosen; null on Cancel, Escape or a backdrop click. showModal() traps focus and
// returns it afterwards.
export function ask(opts: {
    title: string;
    message?: string;
    fields?: Field[];
    action: string;
}): Promise<string[] | null> {
    const inputs = (opts.fields ?? []).map((field, i) => {
        const input = el("input", {
            id: `dialog-field-${i}`,
            name: `field-${i}`,
            required: "",
            maxlength: String(field.maxlength ?? 200),
            autocomplete: field.autocomplete ?? "off",
        });
        input.value = field.value;
        return input;
    });

    const cancel = button("Cancel", () => dialog.close());
    const dialog = el(
        "dialog",
        { class: "dialog", "aria-labelledby": "dialog-title" },
        el(
            "form",
            { method: "dialog" },
            el("h2", { id: "dialog-title" }, opts.title),
            ...(opts.message ? [el("p", { class: "message" }, opts.message)] : []),
            ...inputs.map((input, i) =>
                el("div", { class: "field" }, el("label", { for: input.id }, (opts.fields ?? [])[i].label), input)
            ),
            el(
                "div",
                { class: "dialog-actions" },
                cancel,
                el("button", { type: "submit", class: "primary", value: "ok" }, opts.action)
            )
        )
    );
    closeOnBackdrop(dialog);

    document.body.append(dialog);
    dialog.showModal();
    inputs[0]?.select();

    return new Promise((resolve) => {
        dialog.addEventListener("close", () => {
            dialog.remove();
            resolve(dialog.returnValue === "ok" ? inputs.map((input) => input.value.trim()) : null);
        });
    });
}
