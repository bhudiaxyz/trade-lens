// Trade Lens dialogs: ask() for confirmations and short forms, and the backdrop-click rule Settings shares.

import { el } from "./dom";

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

export type Field = { label: string; value: string; maxlength?: number; autocomplete?: string };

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

    const cancel = el("button", { type: "button", class: "quiet" }, "Cancel");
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
    cancel.addEventListener("click", () => dialog.close());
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
