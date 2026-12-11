// The Settings button (a cog) and its dialog: who is signed in (with their name, edited in the Account dialog), the
// theme, and the chart defaults. Choices save as they're made (preferences.ts; the name in data/user-profile.ts).

import type { User } from "@supabase/supabase-js";
import type { Range } from "../data/market";
import { getUserProfile, PROFILE_NAME_MAX, saveUserProfile, type UserProfile } from "../data/user-profile";
import type { Client } from "../data/supabase";
import { INDICATORS, RANGE_LABELS } from "./chart-options";
import { ask, closeOnBackdrop } from "./dialog";
import { el, errorText, svg } from "./dom";
import { applyTheme, savedRange, savedStudies, savedTheme, saveRange, saveStudies } from "./preferences";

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

// The account box: the user's name (once they've given it) and email, and the button for the Account dialog. The
// profile is read each time Settings opens, so it's never stale.
function accountBox(db: Client, user: User): { box: HTMLElement; refresh: () => Promise<void> } {
    let profile: UserProfile | null = null;
    const name = el("p", { class: "name" });
    const status = el("p", { class: "hint", role: "status", "aria-live": "polite" });
    const edit = el("button", { type: "button", class: "small" }, "Add your name");

    const show = () => {
        name.textContent = profile ? `${profile.firstName} ${profile.lastName}` : "";
        name.hidden = !profile;
        edit.textContent = profile ? "Edit name" : "Add your name";
    };

    async function refresh(): Promise<void> {
        try {
            profile = await getUserProfile(db);
            status.textContent = "";
        } catch (error) {
            status.textContent = `Your name couldn't be loaded: ${errorText(error)}`;
        }
        show();
    }

    edit.addEventListener("click", async () => {
        const values = await ask({
            title: "Account",
            message: user.email ? `Signed in as ${user.email}` : undefined,
            fields: [
                {
                    label: "First name",
                    value: profile?.firstName ?? "",
                    maxlength: PROFILE_NAME_MAX,
                    autocomplete: "given-name",
                },
                {
                    label: "Last name",
                    value: profile?.lastName ?? "",
                    maxlength: PROFILE_NAME_MAX,
                    autocomplete: "family-name",
                },
            ],
            action: "Save",
        });
        if (!values) return;
        const [firstName, lastName] = values;
        try {
            await saveUserProfile(db, { firstName, lastName });
            profile = { firstName, lastName };
            status.textContent = "Saved.";
        } catch (error) {
            status.textContent = `Not saved: ${errorText(error)}`;
        }
        show();
    });

    show();
    const box = el(
        "div",
        { class: "account" },
        el("p", { class: "label" }, "Signed in as"),
        name,
        el("p", { class: "email" }, user.email ?? ""),
        el("div", { class: "account-actions" }, edit),
        status
    );
    return { box, refresh };
}

// showModal() traps focus, closes on Escape and returns focus to the button.
export function settingsButton(db: Client, user: User): HTMLElement {
    const account = accountBox(db, user);
    const themes = (["dark", "light"] as const).map((theme) => {
        const c = choice("radio", "theme", theme, theme === "dark" ? "Dark" : "Light", savedTheme() === theme);
        c.input.addEventListener("change", () => applyTheme(theme));
        return c.tile;
    });

    const range = el(
        "select",
        { id: "setting-range", name: "range" },
        ...RANGE_LABELS.map(([value, label]) => el("option", { value }, label))
    );
    range.value = savedRange();
    range.addEventListener("change", () => saveRange(range.value as Range));

    const studies = savedStudies();
    const indicators = INDICATORS.map(([value, label]) => {
        const c = choice("checkbox", "study", value, label, studies.has(value));
        c.input.addEventListener("change", () => {
            if (c.input.checked) studies.add(value);
            else studies.delete(value);
            saveStudies(studies);
        });
        return c.tile;
    });

    const dialog = el(
        "dialog",
        { class: "dialog settings", "aria-labelledby": "settings-title" },
        el(
            "form",
            { method: "dialog" },
            el("h2", { id: "settings-title" }, "Settings"),
            account.box,
            el("fieldset", {}, el("legend", {}, "Theme"), el("div", { class: "choices" }, ...themes)),
            el(
                "div",
                { class: "field" },
                el("label", { for: "setting-range" }, "Default chart range"),
                range,
                el("p", { class: "hint" }, "The range a price chart opens on.")
            ),
            el(
                "fieldset",
                {},
                el("legend", {}, "Default indicators"),
                el("div", { class: "choices studies" }, ...indicators),
                el("p", { class: "hint" }, "The indicators a price chart opens with.")
            ),
            el("button", { type: "submit", class: "primary" }, "Done")
        )
    );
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
        dialog.showModal();
        void account.refresh();
    });
    return el("span", { class: "settings-slot" }, open, dialog);
}
