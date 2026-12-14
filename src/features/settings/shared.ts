// What the Settings pages share: how a page reaches the dialog (Nav), what each gives the menu (Section), and the
// selectable tile their radios and checkboxes sit in.

import type { Page } from "../../components/dialog";
import { el } from "../../components/dom";

export type Nav = {
    show: (target: Page, focus?: HTMLElement) => void;
    close: () => void;
    toMenu: (from: HTMLElement) => [string, () => void]; // a page's back link to the menu
};

// A menu row and the pages behind it (the first is the one the row opens). `summarise` writes the row's value from
// the current choices; `refresh`, if any, re-reads what's kept in the account each time Settings opens.
export type Section = {
    item: { button: HTMLButtonElement; value: HTMLElement };
    pages: Page[];
    summarise: () => void;
    refresh?: () => Promise<void>;
};

// A checkbox or radio inside a selectable tile.
export function choice(type: "radio" | "checkbox", name: string, value: string, text: string, checked: boolean) {
    const id = `${name}-${value}`;
    const input = el("input", { type, name, value, id });
    input.checked = checked;
    const label = el("span", { class: "text" }, text);
    return { input, label, tile: el("label", { class: "choice", for: id }, input, label) };
}
