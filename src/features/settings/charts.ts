// Settings > Charts: the defaults a price chart opens with (range, style and indicators, comparisons, the technical
// summary's open sections); switching them on a chart doesn't change these. The indicators are a page per group
// (config/chart-options.ts), or found by name on a search page.

import type { Range } from "../../data/market";
import type { Client } from "../../data/supabase";
import { type InstrumentSummary, listIndices } from "../../data/watchlists";
import { INDICATOR_GROUPS, INDICATORS, RANGE_LABELS, type Study, type StudyInfo } from "../../config/chart-options";
import { comparePicker } from "../shared/compare-picker";
import { menuItem, type Page, page, searchPage } from "../../components/dialog";
import { el } from "../../components/dom";
import {
    saveCompares,
    savedCompares,
    savedRange,
    savedStudies,
    savedSummaryOpen,
    saveRange,
    saveStudies,
    saveSummaryOpen,
} from "../../state/preferences";
import { choice, type Nav, type Section } from "./shared";
import { SUMMARY_GROUPS } from "../../analysis/summary";

export function chartsSection(db: Client, nav: Nav): Section {
    const item = menuItem("Charts");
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
    const toCharts = (from: HTMLElement): [string, () => void] => ["Charts", () => nav.show(chartsPage, from)];
    const groups = INDICATOR_GROUPS.map((g, k) => {
        const groupItem = menuItem(g.title);
        const groupPage = page(
            `settings-group-${k}`,
            g.title,
            toCharts(groupItem.button),
            nav.close,
            el("p", { class: "message" }, g.about),
            el(
                "fieldset",
                {},
                el("legend", { class: "visually-hidden" }, g.title),
                el("div", { class: "choices studies" }, ...g.studies.map((i) => tile(i, "study", i.label).tile))
            )
        );
        groupItem.button.addEventListener("click", () => nav.show(groupPage));
        return { g, item: groupItem, groupPage };
    });
    const search = searchPage({
        id: "settings-find",
        title: "Search indicators",
        value: "Find by name",
        label: "Indicator name",
        back: toCharts,
        done: nav.close,
        show: nav.show,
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

    // Which of the technical summary's groups start open; the summary itself is open with any of them.
    const summaryTiles = SUMMARY_GROUPS.map((title) => {
        const c = choice("checkbox", "summary-open", title, title, savedSummaryOpen().has(title));
        c.input.addEventListener("change", () =>
            saveSummaryOpen(new Set(summaryTiles.filter((t) => t.c.input.checked).map((t) => t.title)))
        );
        return { title, c };
    });

    const chartsPage: Page = page(
        "settings-charts",
        "Charts",
        nav.toMenu(item.button),
        nav.close,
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
                ...groups.map((g) => g.item.button)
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
        ),
        el(
            "fieldset",
            { class: "field" },
            el("legend", { class: "label" }, "Technical summary"),
            el("div", { class: "choices studies" }, ...summaryTiles.map((t) => t.c.tile)),
            el(
                "p",
                { class: "hint" },
                "Which groups of the technical summary under a chart start open; with none, the summary starts folded. Folding one on a chart lasts until it closes."
            )
        )
    );

    function summarise(): void {
        const rangeLabel = RANGE_LABELS.find(([r]) => r === savedRange())?.[1] ?? "";
        const on = INDICATORS.filter(([s]) => studies.has(s)).map(([, label]) => label);
        const against = defaults().map((i) => i.symbol);
        item.value.textContent = `${rangeLabel} · ${on.length ? on.join(", ") : "No indicators"}${against.length ? ` · vs ${against.join(", ")}` : ""}`;
        for (const { g, item: row } of groups) {
            const picked = g.studies.filter((i) => studies.has(i.study)).map((i) => i.label);
            row.value.textContent = picked.length ? picked.join(", ") : "None";
        }
    }

    // The catalogue's indices, read once, for the comparisons.
    async function refresh(): Promise<void> {
        const open = savedSummaryOpen(); // the account's, once signed in
        for (const { title, c } of summaryTiles) c.input.checked = open.has(title);
        if (!indices.length) indices = await listIndices(db).catch(() => []);
        compare.set(indices, defaults());
        summarise();
    }

    return { item, pages: [chartsPage, search.page, ...groups.map((g) => g.groupPage)], summarise, refresh };
}
