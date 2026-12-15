// Settings > Theme: the colour themes, each a radio tile with a swatch in its own colours.

import { menuItem, page } from "../../components/dialog";
import { el } from "../../components/dom";
import { applyTheme, savedTheme, shownTheme, type Theme, THEMES } from "../../state/preferences";
import { choice, type Nav, type Section } from "./shared";

const THEME_LABELS: Record<Theme, string> = {
    system: "System",
    dark: "Dark",
    light: "Light",
    terminal: "Terminal",
    midnight: "Midnight",
    paper: "Paper",
    contrast: "High contrast",
};

const SWATCH = ["deck", "signal", "up", "down"]; // the colours a theme's swatch shows, in order (dialog.css)

export function themeSection(nav: Nav): Section {
    const item = menuItem("Theme");
    const themes = THEMES.map((t) => {
        const c = choice("radio", "theme", t, THEME_LABELS[t], savedTheme() === t);
        c.tile.append(
            el(
                "span",
                { class: "swatch", "data-theme": shownTheme(t), "aria-hidden": "true" },
                ...SWATCH.map(() => el("span"))
            )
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
        nav.toMenu(item.button),
        nav.close,
        el(
            "fieldset",
            {},
            el("legend", { class: "visually-hidden" }, "Theme"),
            el("div", { class: "choices" }, ...themes)
        )
    );

    function summarise(): void {
        item.value.textContent = THEME_LABELS[savedTheme()];
    }

    return { item, pages: [themePage], summarise };
}
