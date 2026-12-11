// The user's preferences, kept in localStorage on this device: theme, default chart range and default indicators,
// which the Settings dialog (settings.ts) changes, and the last benchmark chosen on a chart. The rest of the app
// reads them here.

import type { Range } from "../data/market";

import { INDICATORS, RANGE_LABELS, type Study } from "./chart-options";

const THEME_KEY = "trade-lens:theme";
// also read by the inline script in index.html, before first paint
const RANGE_KEY = "trade-lens:chart-range";

const STUDIES_KEY = "trade-lens:chart-studies";

const COMPARE_KEY = "trade-lens:chart-compare";
// a catalogue instrument id

const DEFAULT_RANGE: Range = "1y";

const DEFAULT_STUDIES: readonly Study[] = ["volume"];

// Fired on window when the default indicators change, so an open chart can follow.
export const STUDIES_CHANGED = "trade-lens:studies-changed";

export type Theme = "dark" | "light";

// localStorage can be blocked (private mode, policy); preferences then apply until the page is reloaded.
function load(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function save(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Not saved.
    }
}

export function savedTheme(): Theme {
    return load(THEME_KEY) === "light" ? "light" : "dark";
}

export function applyTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    // The browser's toolbar follows the page colour, read back from the theme so it isn't repeated here.
    const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    if (ink) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ink);
    save(THEME_KEY, theme);
}

// The range a price chart opens on.
export function savedRange(): Range {
    const stored = load(RANGE_KEY);
    return RANGE_LABELS.find(([value]) => value === stored)?.[0] ?? DEFAULT_RANGE;
}

export function saveRange(range: Range): void {
    save(RANGE_KEY, range);
}

// The indicators a price chart opens with; switching them on a chart doesn't change these.
export function savedStudies(): Set<Study> {
    const stored = load(STUDIES_KEY);
    if (stored == null) return new Set(DEFAULT_STUDIES);
    const picked = stored.split(",");
    return new Set(INDICATORS.map(([s]) => s).filter((s) => picked.includes(s)));
}

export function saveStudies(studies: ReadonlySet<Study>): void {
    save(STUDIES_KEY, [...studies].join(","));
    dispatchEvent(new Event(STUDIES_CHANGED));
}

// The index the last chart was compared with, or null.
export function savedCompare(): number | null {
    const id = Number(load(COMPARE_KEY));
    return Number.isInteger(id) && id > 0 ? id : null;
}

export function saveCompare(id: number | null): void {
    save(COMPARE_KEY, id == null ? "" : String(id));
}
