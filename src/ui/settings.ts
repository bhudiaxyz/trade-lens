// The Settings button (a cog) and its dialog: who is signed in, then a menu of Account (their name), Theme and Charts
// (the default range, indicators and comparison index), each opening its own page in the same dialog and showing its current value.
// Choices save as they're made (preferences.ts; the name in data/user-profile.ts).

import type { User } from "@supabase/supabase-js";
import type { Range } from "../data/market";
import { getUserProfile, PROFILE_NAME_MAX, saveUserProfile, type UserProfile } from "../data/user-profile";
import type { Client } from "../data/supabase";
import { type InstrumentSummary, listIndices } from "../data/watchlists";
import { INDICATORS, RANGE_LABELS } from "./chart-options";
import { choiceMenu } from "./choice-menu";
import { closeOnBackdrop } from "./dialog";
import { button, el, errorText, svg } from "./dom";
import {
    applyTheme,
    saveCompare,
    savedCompare,
    savedRange,
    savedStudies,
    savedTheme,
    THEMES,
    saveRange,
    saveStudies,
    type Theme,
} from "./preferences";

const THEME_LABELS: Record<Theme, string> = {
    dark: "Dark",
    light: "Light",
    terminal: "Terminal",
    midnight: "Midnight",
    paper: "Paper",
    contrast: "High contrast",
};

type Page = { section: HTMLElement; heading: HTMLElement };

const SWATCH = ["deck", "signal", "up", "down"]; // the colours a theme's swatch shows, in order (dialog.css)

// A cog: eight square teeth round a ring with a hole, drawn in currentColor on a 24-unit grid.
function cogIcon(): SVGSVGElement {
    const TEETH = 8;
    const [outer, inner, half] = [10.5, 7.6, Math.PI / TEETH / 2.1]; // half: a tooth's half-width, in radians
    const pt = (r: number, t: number) => `${(12 + r * Math.cos(t)).toFixed(2)} ${(12 + r * Math.sin(t)).toFixed(2)}`;
    let d = "";
    for (let i = 0; i < TEETH; i++) {
        const a = (i / TEETH) * Math.PI * 2;
        d += `${i ? "L" : "M"}${pt(inner, a - half * 1.6)} L${pt(outer, a - half)} L${pt(outer, a + half)} L${pt(inner, a + half * 1.6)} `;
        d += `A${inner} ${inner} 0 0 1 ${pt(inner, a + (Math.PI * 2) / TEETH - half * 1.6)} `;
    }
    return svg(
        "svg",
        { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" },
        svg("path", { d: `${d}Z` }),
        svg("circle", { cx: 12, cy: 12, r: 3.2 })
    );
}

// A checkbox or radio inside a selectable tile.
function choice(type: "radio" | "checkbox", name: string, value: string, text: string, checked: boolean) {
    const id = `${name}-${value}`;
    const input = el("input", { type, name, value, id });
    input.checked = checked;
    return { input, tile: el("label", { class: "choice", for: id }, input, text) };
}

// One page of the dialog: a back link (except on the menu), its heading, its content and Done.
function page(id: string, title: string, back: (() => void) | null, done: () => void, ...content: Node[]): Page {
    const heading = el("h2", { id, tabindex: "-1" }, title);
    const head = el("div", { class: "page-head" });
    if (back) {
        head.append(button("← Settings", back, "quiet back"));
    }
    head.append(heading);
    const finish = button("Done", done, "primary");
    const section = el(
        "section",
        { class: "page", "aria-labelledby": id },
        head,
        ...content,
        el("div", { class: "dialog-actions" }, finish)
    );
    return { section, heading };
}

// A menu row: what it's for, its current value, and an arrow to its page.
function menuItem(label: string): { button: HTMLButtonElement; value: HTMLElement } {
    const value = el("span", { class: "value" });
    const button = el(
        "button",
        { type: "button", class: "menu-item" },
        el("span", { class: "label" }, label),
        value,
        el("span", { class: "chevron", "aria-hidden": "true" }, "›")
    );
    return { button, value };
}

// showModal() traps focus, closes on Escape and returns focus to the cog.
export function settingsButton(db: Client, user: User): HTMLElement {
    let profile: UserProfile | null = null;
    const dialog = el("dialog", { class: "dialog settings" });
    const close = () => dialog.close();
    const pages: Page[] = [];

    // Moves to a page, focusing its heading (or `focus`) so keyboards and screen readers start there.
    function show(target: Page, focus: HTMLElement = target.heading): void {
        for (const p of pages) p.section.hidden = p !== target;
        dialog.setAttribute("aria-labelledby", target.heading.id);
        focus.focus();
    }

    // The menu: who is signed in, then a row per page.
    const who = el("p", { class: "name" });
    const signedIn = el(
        "div",
        { class: "account" },
        el("p", { class: "label" }, "Signed in as"),
        who,
        el("p", { class: "email" }, user.email ?? "")
    );
    const account = menuItem("Account");
    const theme = menuItem("Theme");
    const charts = menuItem("Charts");
    const loadStatus = el("p", { class: "hint", role: "status", "aria-live": "polite" });
    const menu = page(
        "settings-title",
        "Settings",
        null,
        close,
        signedIn,
        el("div", { class: "menu" }, account.button, theme.button, charts.button),
        loadStatus
    );
    const toMenu = (from: HTMLElement) => () => show(menu, from);

    // Account: the name, saved to the user's profile.
    const nameInput = (id: string, autocomplete: string) =>
        el("input", { id, required: "", maxlength: String(PROFILE_NAME_MAX), autocomplete });
    const first = nameInput("account-first", "given-name");
    const last = nameInput("account-last", "family-name");
    const saveStatus = el("p", { class: "hint", role: "status", "aria-live": "polite" });
    const nameForm = el(
        "form",
        { class: "name-form" },
        el("div", { class: "field" }, el("label", { for: "account-first" }, "First name"), first),
        el("div", { class: "field" }, el("label", { for: "account-last" }, "Last name"), last),
        el("div", { class: "dialog-actions" }, el("button", { type: "submit", class: "small" }, "Save name")),
        saveStatus
    );
    nameForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const next = { firstName: first.value.trim(), lastName: last.value.trim() };
        if (!next.firstName || !next.lastName) {
            saveStatus.textContent = "Enter both names.";
            return;
        }
        try {
            await saveUserProfile(db, next);
            profile = next;
            saveStatus.textContent = "Saved.";
        } catch (error) {
            saveStatus.textContent = `Not saved: ${errorText(error)}`;
        }
        summarise();
    });
    const accountPage = page(
        "settings-account",
        "Account",
        toMenu(account.button),
        close,
        el("p", { class: "message" }, user.email ? `Signed in as ${user.email}` : "Signed in"),
        nameForm
    );

    // Theme.
    // Each with a swatch in its own colours: panel, accent, up and down.
    const themes = THEMES.map((t) => {
        const c = choice("radio", "theme", t, THEME_LABELS[t], savedTheme() === t);
        c.tile.append(
            el("span", { class: "swatch", "data-theme": t, "aria-hidden": "true" }, ...SWATCH.map(() => el("span")))
        );
        c.input.addEventListener("change", () => {
            applyTheme(t);
            summarise();
        });
        return c.tile;
    });
    const themePage = page(
        "settings-theme",
        "Theme",
        toMenu(theme.button),
        close,
        el(
            "fieldset",
            {},
            el("legend", { class: "visually-hidden" }, "Theme"),
            el("div", { class: "choices" }, ...themes)
        )
    );

    // Charts: the defaults a price chart opens with; switching them on a chart doesn't change these.
    const range = el(
        "select",
        { id: "setting-range", name: "range" },
        ...RANGE_LABELS.map(([value, label]) => el("option", { value }, label))
    );
    range.value = savedRange();
    range.addEventListener("change", () => {
        saveRange(range.value as Range);
        summarise();
    });
    const studies = savedStudies();
    const indicators = INDICATORS.map(([value, label]) => {
        const c = choice("checkbox", "study", value, label, studies.has(value));
        c.input.addEventListener("change", () => {
            if (c.input.checked) studies.add(value);
            else studies.delete(value);
            saveStudies(studies);
            summarise();
        });
        return c.tile;
    });
    // The same searchable menu as Compare with on the chart.
    const compare = choiceMenu("setting-compare", (value) => {
        saveCompare(value ? Number(value) : null);
        summarise();
    });
    let indices: InstrumentSummary[] = []; // read the first time Settings opens
    function fillCompare(): void {
        compare.setChoices(
            [["", "None"], ...indices.map((i): [string, string] => [String(i.id), `${i.name} (${i.symbol})`])],
            String(savedCompare() ?? "")
        );
    }
    const chartsPage = page(
        "settings-charts",
        "Charts",
        toMenu(charts.button),
        close,
        el(
            "div",
            { class: "field" },
            el("label", { for: "setting-range" }, "Default range"),
            range,
            el("p", { class: "hint" }, "The range a price chart opens on.")
        ),
        el(
            "fieldset",
            {},
            el("legend", {}, "Default style and indicators"),
            el("div", { class: "choices studies" }, ...indicators),
            el(
                "p",
                { class: "hint" },
                "How a price chart opens: candles or a line, linear or log scale, and its indicators."
            )
        ),
        el(
            "div",
            { class: "field" },
            el("label", { for: "setting-compare", id: "setting-compare-label" }, "Default comparison"),
            compare.button,
            compare.pop,
            el("p", { class: "hint" }, "The index a price chart opens compared with.")
        )
    );

    pages.push(menu, accountPage, themePage, chartsPage);
    account.button.addEventListener("click", () => show(accountPage));
    theme.button.addEventListener("click", () => show(themePage));
    charts.button.addEventListener("click", () => show(chartsPage));

    // The menu's values, from the current choices.
    function summarise(): void {
        const name = profile ? `${profile.firstName} ${profile.lastName}` : "";
        who.textContent = name;
        who.hidden = !profile;
        account.value.textContent = name || "Add your name";
        theme.value.textContent = THEME_LABELS[savedTheme()];
        const rangeLabel = RANGE_LABELS.find(([r]) => r === savedRange())?.[1] ?? "";
        const on = INDICATORS.filter(([s]) => studies.has(s)).map(([, label]) => label);
        const against = indices.find((i) => i.id === savedCompare());
        charts.value.textContent = `${rangeLabel} · ${on.length ? on.join(", ") : "No indicators"}${against ? ` · vs ${against.symbol}` : ""}`;
    }

    // The profile is read each time Settings opens, so it's never stale.
    async function refresh(): Promise<void> {
        try {
            profile = await getUserProfile(db);
            loadStatus.textContent = "";
        } catch (error) {
            loadStatus.textContent = `Your name couldn't be loaded: ${errorText(error)}`;
        }
        if (!indices.length) indices = await listIndices(db).catch(() => []);
        fillCompare();
        first.value = profile?.firstName ?? "";
        last.value = profile?.lastName ?? "";
        saveStatus.textContent = "";
        summarise();
    }

    dialog.append(...pages.map((p) => p.section));
    dialog.addEventListener("close", () => {
        for (const p of pages) p.section.hidden = p !== menu;
    });
    closeOnBackdrop(dialog);

    const open = el(
        "button",
        {
            type: "button",
            class: "quiet icon-button",
            "aria-haspopup": "dialog",
            "aria-label": "Settings",
            title: "Settings",
        },
        cogIcon()
    );
    open.addEventListener("click", () => {
        summarise();
        dialog.showModal();
        show(menu, account.button);
        void refresh();
    });
    return el("span", { class: "settings-slot" }, open, dialog);
}
