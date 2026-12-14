// The screener's view: every instrument in the user's lists (and the curated ones, with "Curated lists too") with a
// recent signal, near a 52-week extreme or leading on relative strength, found when it's opened (analysis/screener.ts),
// with toggles to narrow it to some screens. Read only.

import { getQuotes } from "../../data/market";
import type { InstrumentSummary, Watchlist } from "../../data/watchlists";
import { el, errorText, toggles } from "../../components/dom";
import { benchmarkIn } from "../../state/preferences";
import { NEAR_52W, scan as screen, SCREENS, type Screen } from "../../analysis/screener";
import type { Workspace } from "./shared";
import { DAILY_RANGE, RECENT_BARS } from "../../analysis/daily";

const SCREENER_SLUG = "signals"; // its ?list= key; a curated list can't take it (see index.ts's load)

const screensOn = new Set<Screen>(); // the screens picked, for the session; none on shows every hit

// `list` is the screener as a list for the rail and the URL; `reset` marks it for a new scan (the lists or the
// benchmark changed); `render` fills the view.
export function screenerView(ws: Workspace): {
    list: Watchlist;
    slug: string;
    scanned: () => boolean;
    reset: () => void;
    render: () => void;
} {
    const screener: Watchlist = { id: 0, slug: SCREENER_SLUG, name: "Screener", items: [] };
    let hits = new Map<number, Set<Screen>>(); // what each instrument was found for
    let scanned = false;
    let wide = false; // the curated lists too
    let scans = 0; // the latest scan, so an earlier one that ends later is dropped

    // The instruments for the screens that are on (all of them when none is).
    const screened = (): Watchlist => ({
        ...screener,
        items: screener.items.filter(
            (i) => !screensOn.size || [...(hits.get(i.id) ?? [])].some((h) => screensOn.has(h))
        ),
    });

    // Fills the screener from the user's instruments, each once.
    async function scan(table: HTMLElement): Promise<void> {
        const scope = wide ? "your watchlists and the curated lists" : "your watchlists";
        ws.status.textContent = `Scanning ${scope} for signals…`;
        const run = ++scans;
        const unique = new Map<number, InstrumentSummary>();
        for (const list of ws.lists())
            if (list !== screener && (wide || !list.slug)) for (const item of list.items) unique.set(item.id, item);
        const items = [...unique.values()];
        try {
            const bench = benchmarkIn(ws.indices());
            const daily = await getQuotes(ws.db, bench ? [...items, bench] : items, DAILY_RANGE);
            if (run !== scans) return;
            const found = screen(items, daily, bench);
            hits = found.hits;
            screener.items = found.order;
            scanned = true;
            ws.renderNav();
            if (ws.selected() !== screener || !table.isConnected) return;
            ws.status.textContent = screener.items.length
                ? ""
                : `Nothing in ${scope}' ${items.length} instruments to show: no signals in the last ${RECENT_BARS} sessions, none near a 52-week high or low, and no leaders.`;
            ws.renderTable(table, screened());
            ws.readUrl(); // a bookmarked instrument can open now
        } catch (error) {
            if (run === scans) ws.status.textContent = `Signals aren't available: ${errorText(error)}`;
        }
    }

    function render(): void {
        const table = el("div", { class: "table-wrap" });
        const filters = toggles(
            "Screens",
            SCREENS,
            (s) => screensOn.has(s),
            (s) => {
                if (!screensOn.delete(s)) screensOn.add(s);
                if (scanned) ws.renderTable(table, screened());
            }
        );
        filters.group.classList.add("screens", "small");
        const scope = toggles(
            "Scope",
            [[true, "Curated lists too"]],
            () => wide,
            () => {
                wide = !wide;
                void scan(table);
            }
        );
        scope.group.classList.add("small");
        ws.view.replaceChildren(
            el("div", { class: "list-head" }, el("h2", { id: "list-title", tabindex: "-1" }, screener.name)),
            el(
                "p",
                { class: "hint" },
                `Instruments in your watchlists (and the curated lists, if you pick them) with a signal in the last ${RECENT_BARS} sessions, within ${NEAR_52W * 100}% of a 52-week high or low, or among the strongest quarter against the benchmark (leaders); latest signal first. Pick screens to narrow it down; hover over a tag for its signals.`
            ),
            scope.group,
            filters.group,
            ws.status,
            table
        );
        if (scanned) ws.renderTable(table, screened());
        else void scan(table);
    }

    return { list: screener, slug: SCREENER_SLUG, scanned: () => scanned, reset: () => (scanned = false), render };
}
