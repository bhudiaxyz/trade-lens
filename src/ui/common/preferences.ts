// The user's preferences: theme, default chart range and default indicators, which the Settings dialog
// (settings.ts) changes, and the last benchmark chosen on a chart. The rest of the app reads them here. They're
// kept in localStorage on this device and, while signed in, in the user's account too (data/user-preferences.ts),
// so they follow the user to other devices.

import type { Range } from "../../data/market";
import type { Client } from "../../data/supabase";
import type { InstrumentSummary } from "../../data/watchlists";
import { loadPreferences, savePreference } from "../../data/user-preferences";
import { INDICATORS, RANGE_LABELS, type Study } from "./chart-options";

// Preference names, as the account stores them; localStorage keys are these with this prefix.
const STORAGE_PREFIX = "trade-lens:";

const THEME = "theme"; // trade-lens:theme is also read by the inline script in index.html, before first paint

const RANGE = "chart-range";

const STUDIES = "chart-studies";

const COMPARE = "chart-compare"; // a catalogue instrument id

const SYNCED = [THEME, RANGE, STUDIES, COMPARE];

const DEFAULT_RANGE: Range = "1y";

const DEFAULT_STUDIES: readonly Study[] = ["volume"];

const FALLBACK_BENCHMARK = "SPX"; // the benchmark when Settings has no default comparison

// Fired on window when the default indicators change, so an open chart can follow.
export const STUDIES_CHANGED = "trade-lens:studies-changed";

export const THEMES = ["dark", "light", "terminal", "midnight", "paper", "contrast"] as const; // theme.css, index.html

export type Theme = (typeof THEMES)[number];

let account: Client | null = null; // whose account saves go to, while signed in

// localStorage can be blocked (private mode, policy); preferences then apply until the page is reloaded.
function load(name: string): string | null {
    try {
        return localStorage.getItem(STORAGE_PREFIX + name);
    } catch {
        return null;
    }
}

function store(name: string, value: string): void {
    try {
        localStorage.setItem(STORAGE_PREFIX + name, value);
    } catch {
        // Not saved.
    }
}

// The account copy is best effort: if it fails, this device keeps the choice and the next save tries again.
function push(name: string, value: string): void {
    if (account) savePreference(account, name, value).catch(() => {});
}

function save(name: string, value: string): void {
    store(name, value);
    push(name, value);
}

function paintTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.removeProperty("background"); // index.html's before-paint colour; the CSS has it now
    // The browser's toolbar follows the page colour, read back from the theme so it isn't repeated here.
    const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    if (ink) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ink);
}

// On sign-in (db), before the workspace is built: the account's values replace this device's, and those the
// account doesn't have yet are saved to it from here. From then on every save goes to both. null on sign-out.
export async function syncPreferences(db: Client | null): Promise<void> {
    account = db;
    if (!db) return;
    let remote: Map<string, string>;
    try {
        remote = await loadPreferences(db);
    } catch {
        return; // offline, or the table isn't there yet: this device's preferences stay in use
    }
    for (const name of SYNCED) {
        const value = remote.get(name);
        if (value != null) store(name, value);
        else {
            const local = load(name);
            if (local != null) push(name, local);
        }
    }
    paintTheme(savedTheme());
}

export function savedTheme(): Theme {
    return THEMES.find((t) => t === load(THEME)) ?? "dark";
}

export function applyTheme(theme: Theme): void {
    paintTheme(theme);
    save(THEME, theme);
}

// The range a price chart opens on.
export function savedRange(): Range {
    const stored = load(RANGE);
    return RANGE_LABELS.find(([value]) => value === stored)?.[0] ?? DEFAULT_RANGE;
}

export function saveRange(range: Range): void {
    save(RANGE, range);
}

// The indicators a price chart opens with; switching them on a chart doesn't change these.
export function savedStudies(): Set<Study> {
    const stored = load(STUDIES);
    if (stored == null) return new Set(DEFAULT_STUDIES);
    const picked = stored.split(",");
    return new Set(INDICATORS.map(([s]) => s).filter((s) => picked.includes(s)));
}

export function saveStudies(studies: ReadonlySet<Study>): void {
    save(STUDIES, [...studies].join(","));
    dispatchEvent(new Event(STUDIES_CHANGED));
}

// The index a chart opens compared with (Settings > Charts), or null.
export function savedCompare(): number | null {
    const id = Number(load(COMPARE));
    return Number.isInteger(id) && id > 0 ? id : null;
}

// The benchmark for relative strength, beta and the leaders screen: Settings' default comparison among `indices`,
// else the S&P 500, if the catalogue has it.
export function benchmarkIn(indices: InstrumentSummary[]): InstrumentSummary | null {
    return indices.find((i) => i.id === savedCompare()) ?? indices.find((i) => i.symbol === FALLBACK_BENCHMARK) ?? null;
}

export function saveCompare(id: number | null): void {
    save(COMPARE, id == null ? "" : String(id));
}
