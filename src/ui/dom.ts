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

export function errorText(error: unknown): string {
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
        // 42501: a row-level security or privilege refusal from db/schema.sql's policies.
        if ("code" in error && error.code === "42501") return "You're not allowed to do that.";
        return error.message;
    }
    return String(error);
}
