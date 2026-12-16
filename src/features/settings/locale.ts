// Settings > Locale: the time zone (a quote's time beside the exchange's) and the date format used everywhere.

import { choiceMenu } from "../../components/choice-menu";
import { menuItem, page } from "../../components/dialog";
import { el } from "../../components/dom";
import { chartDate, DATE_FORMATS, type DateFormat, namedZone, toUnix, zoneLabel } from "../../lib/format";
import { saveDateFormat, savedDateFormat, savedTimeZone, saveTimeZone } from "../../state/preferences";
import type { Nav, Section } from "./shared";

export function localeSection(nav: Nav): Section {
    const item = menuItem("Locale");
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
    // Each format with today's date in it, so the choice shows what it does.
    const dateFormat = el("select", { id: "setting-date", name: "date-format" });
    const now = toUnix(Date.now());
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
        nav.toMenu(item.button),
        nav.close,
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

    function summarise(): void {
        item.value.textContent = `${zoneLabel(savedTimeZone())} · ${savedDateFormat()}`;
    }

    return { item, pages: [localePage], summarise };
}
