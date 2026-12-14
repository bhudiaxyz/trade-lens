// The Settings button (a cog) and its dialog: who is signed in, then a menu of Account (their name), Locale (time zone
// and date format), Theme and Charts (the default range, indicators and comparisons), each a section in its own file
// (shared.ts) opening its own pages in the same dialog and showing its current value. Choices save as they're made
// (state/preferences.ts; the name in data/user-profile.ts).

import type { User } from "@supabase/supabase-js";
import type { Client } from "../../data/supabase";
import { page, pagedDialog } from "../../components/dialog";
import { el, svg } from "../../components/dom";
import { accountSection } from "./account";
import { chartsSection } from "./charts";
import { localeSection } from "./locale";
import type { Nav } from "./shared";
import { themeSection } from "./theme";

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

export function settingsButton(db: Client, user: User): HTMLElement {
    const { dialog, add, show, close } = pagedDialog("settings");
    const who = el("p", { class: "name" });
    const loadStatus = el("p", { class: "hint", role: "status", "aria-live": "polite" });
    const nav: Nav = { show, close, toMenu: (from) => ["Settings", () => show(menu, from)] };
    const sections = [
        accountSection(db, user, nav, { who, loadStatus }),
        localeSection(nav),
        themeSection(nav),
        chartsSection(db, nav),
    ];

    // The menu: who is signed in, then a row per section.
    const menu = page(
        "settings-title",
        "Settings",
        null,
        close,
        el(
            "div",
            { class: "account" },
            el("p", { class: "label" }, "Signed in as"),
            who,
            el("p", { class: "email" }, user.email ?? "")
        ),
        el("div", { class: "menu" }, ...sections.map((s) => s.item.button)),
        loadStatus
    );
    add(menu, ...sections.flatMap((s) => s.pages));
    for (const s of sections) s.item.button.addEventListener("click", () => show(s.pages[0]));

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
        for (const s of sections) s.summarise();
        dialog.showModal();
        show(menu, sections[0].item.button);
        for (const s of sections) void s.refresh?.();
    });
    return el("span", { class: "settings-slot" }, open, dialog);
}
