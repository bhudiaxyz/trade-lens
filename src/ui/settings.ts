// The Settings button (a cog) and its dialog: who is signed in, then a menu of Account (their name), Locale (their
// time zone), Theme and Charts (the default range, indicators and comparison index), each opening its own page in the
// same dialog and showing its current value. Charts' indicators are a page per group (common/chart-options.ts), or found by name on a search page.
// Choices save as they're made (common/preferences.ts; the name in data/user-profile.ts).

import type { User } from "@supabase/supabase-js";
import type { Range } from "../data/market";
import { getUserProfile, PROFILE_NAME_MAX, saveUserProfile, type UserProfile } from "../data/user-profile";
import type { Client } from "../data/supabase";
import { type InstrumentSummary, listIndices } from "../data/watchlists";
import { INDICATOR_GROUPS, INDICATORS, RANGE_LABELS, type Study, type StudyInfo } from "./common/chart-options";
import { choiceMenu } from "./common/choice-menu";
import { comparePicker } from "./common/compare-picker";
import { menuItem, page, pagedDialog, searchPage } from "./common/dialog";
import { el, errorText, svg } from "./common/dom";
import { chartDate, DATE_FORMATS, type DateFormat, namedZone, zoneLabel } from "./common/format";
import {
    applyTheme,
    saveCompares,
    savedCompares,
    savedRange,
    savedStudies,
    savedTheme,
    savedTimeZone,
    savedDateFormat,
    saveDateFormat,
    THEMES,
    saveRange,
    saveStudies,
    saveTimeZone,
    type Theme,
} from "./common/preferences";

const THEME_LABELS: Record<Theme, string> = {
    dark: "Dark",
    light: "Light",
    terminal: "Terminal",
    midnight: "Midnight",
    paper: "Paper",
    contrast: "High contrast",
};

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
    const label = el("span", { class: "text" }, text);
    return { input, label, tile: el("label", { class: "choice", for: id }, input, label) };
}

export function settingsButton(db: Client, user: User): HTMLElement {
    let profile: UserProfile | null = null;
    const { dialog, add, show, close } = pagedDialog("settings");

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
    const locale = menuItem("Locale");
    const theme = menuItem("Theme");
    const charts = menuItem("Charts");
    const loadStatus = el("p", { class: "hint", role: "status", "aria-live": "polite" });
    const menu = page(
        "settings-title",
        "Settings",
        null,
        close,
        signedIn,
        el("div", { class: "menu" }, account.button, locale.button, theme.button, charts.button),
        loadStatus
    );
    const toMenu = (from: HTMLElement): [string, () => void] => ["Settings", () => show(menu, from)];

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
    const zone = choiceMenu("setting-zone", (value) => {
        saveTimeZone(value);
        summarise();
    });
    // Only zones with an abbreviation, as the browser names them (so an alias such as Asia/Calcutta appears once),
    // UTC first, then in name order; a saved zone from outside them stays listed so it shows as chosen.
    const zones = Intl.supportedValuesOf("timeZone")
        .filter((z) => z !== "UTC" && (namedZone(z) || z === savedTimeZone()))
        .sort((a, b) => a.localeCompare(b, "en"));
    zone.setChoices(
        ["UTC", ...zones].map((z) => [z, zoneLabel(z)]),
        savedTimeZone()
    );
    const accountPage = page(
        "settings-account",
        "Account",
        toMenu(account.button),
        close,
        el("p", { class: "message" }, user.email ? `Signed in as ${user.email}` : "Signed in"),
        nameForm
    );

    // Locale: the time zone.
    // Each format with today's date in it, so the choice shows what it does.
    const dateFormat = el("select", { id: "setting-date", name: "date-format" });
    const now = Date.now() / 1000;
    dateFormat.append(
        ...DATE_FORMATS.map((f) => el("option", { value: f }, `${f} (${chartDate(undefined, false, f)(now)})`))
    );
    dateFormat.value = savedDateFormat();
    dateFormat.addEventListener("change", () => {
        saveDateFormat(dateFormat.value as DateFormat);
        summarise();
    });
    const localePage = page(
        "settings-locale",
        "Locale",
        toMenu(locale.button),
        close,
        el(
            "div",
            { class: "field" },
            el("label", { for: "setting-zone", id: "setting-zone-label" }, "Time zone"),
            zone.button,
            zone.pop,
            el(
                "p",
                { class: "hint" },
                "Shown in brackets after a quote's exchange time (As of, Closed). Times on charts and in the price history stay in UTC."
            )
        ),
        el(
            "div",
            { class: "field" },
            el("label", { for: "setting-date" }, "Date format"),
            dateFormat,
            el("p", { class: "hint" }, "How dates show everywhere: charts, tables, lists and quotes.")
        )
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
    // The default style and indicators: a page per group, and a search page over them all. A study's tiles on the
    // two pages stay in step.
    const studies = savedStudies();
    const inputs = new Map<Study, HTMLInputElement[]>();
    const tile = (info: StudyInfo, name: string, text: string) => {
        const c = choice("checkbox", name, info.study, text, studies.has(info.study));
        inputs.set(info.study, [...(inputs.get(info.study) ?? []), c.input]);
        c.input.addEventListener("change", () => {
            if (c.input.checked) studies.add(info.study);
            else studies.delete(info.study);
            for (const other of inputs.get(info.study) ?? []) other.checked = c.input.checked;
            saveStudies(studies);
            summarise();
        });
        return c;
    };
    const toCharts = (from: HTMLElement): [string, () => void] => ["Charts", () => show(chartsPage, from)];
    const groups = INDICATOR_GROUPS.map((g, k) => {
        const item = menuItem(g.title);
        const groupPage = page(
            `settings-group-${k}`,
            g.title,
            toCharts(item.button),
            close,
            el("p", { class: "message" }, g.about),
            el(
                "fieldset",
                {},
                el("legend", { class: "visually-hidden" }, g.title),
                el("div", { class: "choices studies" }, ...g.studies.map((i) => tile(i, "study", i.label).tile))
            )
        );
        item.button.addEventListener("click", () => show(groupPage));
        return { g, item, groupPage };
    });
    const search = searchPage({
        id: "settings-find",
        title: "Search indicators",
        value: "Find by name",
        label: "Indicator name",
        back: toCharts,
        done: close,
        show,
        items: INDICATOR_GROUPS.flatMap((g) =>
            g.studies.map((i) => {
                const c = tile(i, "study-find", i.name);
                return {
                    row: c.tile,
                    name: c.label,
                    text: i.name,
                    words: `${i.label} ${i.name} ${g.title}`.toLowerCase(),
                };
            })
        ),
        list: (rows) =>
            el(
                "fieldset",
                {},
                el("legend", { class: "visually-hidden" }, "Matching indicators"),
                el("div", { class: "choices studies" }, ...rows)
            ),
    });
    // The same picker as Compare with on the chart, over the catalogue's indices.
    const compare = comparePicker("setting-compare", (picked) => {
        saveCompares(picked.map((i) => i.id));
        summarise();
    });
    let indices: InstrumentSummary[] = []; // read the first time Settings opens
    const defaults = () => savedCompares().flatMap((id) => indices.find((i) => i.id === id) ?? []);
    const fillCompare = () => compare.set(indices, defaults());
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
            "div",
            { class: "field" },
            el("p", { class: "label", id: "settings-studies-label" }, "Default style and indicators"),
            el(
                "div",
                { class: "menu", role: "group", "aria-labelledby": "settings-studies-label" },
                search.item,
                ...groups.map(({ item }) => item.button)
            ),
            el("p", { class: "hint" }, "How a price chart opens: its style and which indicators are on.")
        ),
        el(
            "div",
            { class: "field" },
            el("label", { for: "setting-compare", id: "setting-compare-label" }, "Default comparisons"),
            el("div", { class: "compare-row" }, compare.button, compare.pop, compare.chips),
            el(
                "p",
                { class: "hint" },
                "Up to three indices a price chart opens compared with. The first is also the benchmark for relative strength, beta and the leaders screen."
            )
        )
    );

    add(menu, accountPage, localePage, themePage, chartsPage, search.page, ...groups.map(({ groupPage }) => groupPage));
    account.button.addEventListener("click", () => show(accountPage));
    locale.button.addEventListener("click", () => show(localePage));
    theme.button.addEventListener("click", () => show(themePage));
    charts.button.addEventListener("click", () => show(chartsPage));

    // The menu's values, from the current choices.
    function summarise(): void {
        const name = profile ? `${profile.firstName} ${profile.lastName}` : "";
        who.textContent = name;
        who.hidden = !profile;
        account.value.textContent = name || "Add your name";
        locale.value.textContent = `${zoneLabel(savedTimeZone())} · ${savedDateFormat()}`;
        theme.value.textContent = THEME_LABELS[savedTheme()];
        const rangeLabel = RANGE_LABELS.find(([r]) => r === savedRange())?.[1] ?? "";
        const on = INDICATORS.filter(([s]) => studies.has(s)).map(([, label]) => label);
        const against = defaults().map((i) => i.symbol);
        charts.value.textContent = `${rangeLabel} · ${on.length ? on.join(", ") : "No indicators"}${against.length ? ` · vs ${against.join(", ")}` : ""}`;
        for (const { g, item } of groups) {
            const picked = g.studies.filter((i) => studies.has(i.study)).map((i) => i.label);
            item.value.textContent = picked.length ? picked.join(", ") : "None";
        }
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
