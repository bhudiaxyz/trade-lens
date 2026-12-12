// DOM helpers used across the UI: el() and svg() element builders, a row of toggle buttons, and errorText() for
// user-facing messages.

const SVG_NS = "http://www.w3.org/2000/svg";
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

// A row of toggle buttons; `isOn` decides each one's aria-pressed, `sync` re-reads them all.
export function toggles<T>(
    label: string,
    items: readonly [T, string][],
    isOn: (value: T) => boolean,
    onClick: (value: T) => void
): { group: HTMLElement; sync: () => void } {
    const buttons = items.map(([value, text]) => {
        const b = el("button", { type: "button", class: "quiet" }, text);
        b.addEventListener("click", () => {
            onClick(value);
            sync();
        });
        return b;
    });
    const sync = () => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(isOn(items[i][0]))));
    sync();
    return { group: el("div", { class: "ranges", role: "group", "aria-label": label }, ...buttons), sync };
}

export function errorText(error: unknown): string {
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
        // 42501: a row-level security or privilege refusal from db/schema.sql's policies.
        if ("code" in error && error.code === "42501") return "You're not allowed to do that.";
        return error.message;
    }
    return String(error);
}
