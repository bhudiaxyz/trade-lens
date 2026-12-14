// The chart's study toggles: a labelled row per group (config/chart-options.ts), each toggle with its full name as a
// tooltip, folded under an "Indicators" title that lists what's on, so a folded row still says what the chart shows.

import { type Study, STUDY_GROUPS } from "../../config/chart-options";
import { el, fold, toggles } from "../../components/dom";

const INDICATORS_TITLE = "Indicators";

// Folded at first on a phone (layout.css's 760px), open elsewhere; a choice holds for the session.
const openFolds = new Set(matchMedia("(max-width: 760px)").matches ? [] : [INDICATORS_TITLE]);

// The toggles change `studies`, the chart's, in place, then call `onChange`; `sync` shows a change made elsewhere.
export function studyToggles(studies: Set<Study>, onChange: () => void): { element: HTMLElement; sync: () => void } {
    const onText = el("span", { class: "on" });
    const showOn = () => {
        const on = STUDY_GROUPS.flatMap((g) => g.studies.filter((i) => studies.has(i.study)).map((i) => i.label));
        onText.textContent = on.length ? on.join(", ") : "None on";
    };
    const rows = STUDY_GROUPS.map(({ title, studies: items }) => {
        const row = toggles(
            title,
            items.map((i): [Study, string] => [i.study, i.label]),
            (s) => studies.has(s),
            (s) => {
                if (!studies.delete(s)) studies.add(s);
                showOn();
                onChange();
            }
        );
        row.group.classList.add("small");
        items.forEach((item, i) => row.group.children[i].setAttribute("title", item.name));
        return { row, element: el("div", { class: "study-group" }, el("span", { class: "label" }, title), row.group) };
    });
    const element = fold(INDICATORS_TITLE, openFolds, el("div", { class: "studies" }, ...rows.map((r) => r.element)));
    element.firstElementChild?.append(onText);
    showOn();
    return {
        element,
        sync: () => {
            rows.forEach((r) => r.row.sync());
            showOn();
        },
    };
}
