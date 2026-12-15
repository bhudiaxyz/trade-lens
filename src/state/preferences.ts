// The user's preferences, which the Settings dialog (features/settings/) changes: theme, time zone, date format, and
// the default chart range, indicators and comparisons, and which parts of the technical summary start open. The rest of
// the app reads them here. They're kept in localStorage on this device and, while signed in, in the user's account too
// (data/user-preferences.ts), so they follow the user to other devices.

import type { Range } from "../data/market";
import type { Client } from "../data/supabase";
import type { InstrumentSummary } from "../data/watchlists";
import { loadPreferences, savePreference } from "../data/user-preferences";
import { COMPARE_CLASSES, INDICATORS, RANGE_LABELS, type Study, SUMMARY_TITLE } from "../config/chart-options";
import { DATE_FORMATS, type DateFormat, setDateFormat } from "../lib/format";
import { SUMMARY_GROUPS, type SummaryGroup } from "../analysis/summary";

// Preference names, as the account stores them; localStorage keys are these with this prefix.
const STORAGE_PREFIX = "trade-lens:";

const THEME = "theme"; // trade-lens:theme is also read by the inline script in index.html, before first paint

const TIME_ZONE = "timezone"; // an IANA name

const DATE_FORMAT = "date-format"; // one of DATE_FORMATS

const RANGE = "chart-range";

const STUDIES = "chart-studies";

const COMPARE = "chart-compare"; // catalogue instrument ids, comma-separated (one, from before there could be more)

const SUMMARY_OPEN = "summary-open"; // the technical summary's groups that start open, by title, comma-separated

const SYNCED = [THEME, TIME_ZONE, DATE_FORMAT, RANGE, STUDIES, COMPARE, SUMMARY_OPEN];

const DEFAULT_TIME_ZONE = "UTC";

const DEFAULT_RANGE: Range = "1y";

const DEFAULT_STUDIES: readonly Study[] = ["volume"];

const DEFAULT_SUMMARY_OPEN: readonly SummaryGroup[] = [SUMMARY_GROUPS[0]];

const FALLBACK_BENCHMARK = "SPX"; // the benchmark when Settings has no default comparison

// Fired on window when the default indicators change, so an open chart can follow.
export const STUDIES_CHANGED = "trade-lens:studies-changed";

// Fired on window when the default range or comparison changes, so an open chart (and, for the comparison, the
// benchmark the summary, relative strength and leaders use) follows.
export const RANGE_CHANGED = "trade-lens:range-changed";

export const COMPARE_CHANGED = "trade-lens:compare-changed";

// Fired on window when the technical summary's open sections change, so an open panel's summary follows.
export const SUMMARY_CHANGED = "trade-lens:summary-changed";

// Fired on window when the time zone or date format changes, so an open panel's dates and times follow.
export const LOCALE_CHANGED = "trade-lens:locale-changed";

// theme.css, index.html; "system" isn't a theme in theme.css but shows dark or light, as the device is set.
export const THEMES = ["system", "dark", "light", "terminal", "midnight", "paper", "contrast"] as const;

const SYSTEM_LIGHT = window.matchMedia("(prefers-color-scheme: light)");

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
    // Following the device: repaint when it switches between light and dark; any other theme stops listening.
    SYSTEM_LIGHT.onchange = theme === "system" ? () => paintTheme(theme) : null;
    document.documentElement.dataset.theme = shownTheme(theme);
    document.documentElement.style.removeProperty("background"); // index.html's before-paint colour; the CSS has it now
    // The browser's toolbar follows the page colour, read back from the theme so it isn't repeated here.
    const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    if (ink) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ink);
}

// On sign-in (db), before the workspace is built: the account's values replace this device's, and those the
// account doesn't have yet are saved to it from here. From then on every save goes to both. null on sign-out.
export async function syncPreferences(db: Client | null): Promise<void> {
    account = db;
    if (!db) return paintTheme(savedTheme());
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
    setDateFormat(savedDateFormat());
}

export function savedTheme(): Theme {
    return THEMES.find((t) => t === load(THEME)) ?? "dark";
}

// The theme.css theme a choice shows: "system" is dark or light, as the device is set now.
export function shownTheme(theme: Theme): Exclude<Theme, "system"> {
    return theme === "system" ? (SYSTEM_LIGHT.matches ? "light" : "dark") : theme;
}

export function applyTheme(theme: Theme): void {
    paintTheme(theme);
    save(THEME, theme);
}

// The zone a quote's time is also shown in (beside the exchange's); one the browser doesn't know falls back to UTC.
export function savedTimeZone(): string {
    const stored = load(TIME_ZONE);
    if (!stored) return DEFAULT_TIME_ZONE;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: stored });
        return stored;
    } catch {
        return DEFAULT_TIME_ZONE;
    }
}

export function saveTimeZone(timeZone: string): void {
    save(TIME_ZONE, timeZone);
    dispatchEvent(new Event(LOCALE_CHANGED));
}

export function savedDateFormat(): DateFormat {
    return DATE_FORMATS.find((f) => f === load(DATE_FORMAT)) ?? DATE_FORMATS[0];
}

export function saveDateFormat(format: DateFormat): void {
    setDateFormat(format);
    save(DATE_FORMAT, format);
    dispatchEvent(new Event(LOCALE_CHANGED));
}

// The range a price chart opens on.
export function savedRange(): Range {
    const stored = load(RANGE);
    return RANGE_LABELS.find(([value]) => value === stored)?.[0] ?? DEFAULT_RANGE;
}

export function saveRange(range: Range): void {
    save(RANGE, range);
    dispatchEvent(new Event(RANGE_CHANGED));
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

// The indices a chart opens compared with (Settings > Charts), in order, at most a chart's worth.
export function savedCompares(): number[] {
    const ids = (load(COMPARE) ?? "").split(",").map(Number);
    return ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, COMPARE_CLASSES.length);
}

// The benchmark for relative strength, beta and the leaders screen: the first of Settings' default comparisons
// among `indices`, else the S&P 500, if the catalogue has it.
export function benchmarkIn(indices: InstrumentSummary[]): InstrumentSummary | null {
    const first = savedCompares()
        .map((id) => indices.find((i) => i.id === id))
        .find((i) => i);
    return first ?? indices.find((i) => i.symbol === FALLBACK_BENCHMARK) ?? null;
}

export function saveCompares(ids: readonly number[]): void {
    save(COMPARE, ids.join(","));
    dispatchEvent(new Event(COMPARE_CHANGED));
}

// The technical summary's sections that start open: the groups Settings > Charts picks and, with any of them, the
// summary itself (folded with none). Folding one on a chart lasts while it's open.
export function savedSummaryOpen(): Set<string> {
    const stored = load(SUMMARY_OPEN);
    const picked = stored == null ? DEFAULT_SUMMARY_OPEN : stored.split(",");
    const groups = SUMMARY_GROUPS.filter((g) => picked.includes(g));
    return new Set(groups.length ? [SUMMARY_TITLE, ...groups] : []);
}

export function saveSummaryOpen(open: ReadonlySet<SummaryGroup>): void {
    save(SUMMARY_OPEN, [...open].join(","));
    dispatchEvent(new Event(SUMMARY_CHANGED));
}

setDateFormat(savedDateFormat()); // this device's, until sign-in brings the account's
