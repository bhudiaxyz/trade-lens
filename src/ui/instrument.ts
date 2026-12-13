// The instrument panel: name and venue, today's price and move, a price chart over a chosen range with studies and
// up to three comparisons, what followed the chart's signals, the price history, a grid of key stats with risk from
// daily bars, and the user's notes and marked prices. Data comes from the market function (src/data/market.ts);
// fields a source doesn't have are left out.

import type { Client } from "../data/supabase";
import { listIndices, type InstrumentSummary, type Watchlist } from "../data/watchlists";
import { getDetail, getQuotes, QUOTE_TTL_MS, type DetailResponse, type Range } from "../data/market";
import { atr } from "../analysis/indicators";
import { AHEAD_BARS, trackRecord } from "../analysis/performance";
import { signals } from "../analysis/signals";
import { INDICATORS, PANE_STUDIES, RANGE_LABELS, STUDY_LABELS } from "./chart-options";
import { studyPane } from "./charts/panes";
import { COMPARE_CLASSES, priceChart } from "./charts/price";
import { linkHover, points } from "./charts/shared";
import { moveBadge } from "./charts/sparkline";
import { button, el, errorText, statusLine, toggles } from "./dom";
import { choiceMenu } from "./choice-menu";
import { change, currencyLabel, direction, marketTime, percent, price, venue } from "./format";
import { historyTable, rangeBars, statsGrid, trackTable } from "./instrument-tables";
import { notesCard } from "./instrument-notes";
import { savedCompare, savedRange, savedStudies, STUDIES_CHANGED } from "./preferences";
import { DAILY_RANGE } from "./quote-rows";

const STOP_ATR = 2; // a stop this many average true ranges under the price, a common volatility stop

// Renders the panel into `panel` for an instrument opened from `list`; returns a function that releases what it
// holds (call it when the panel closes or shows another instrument).
export function renderInstrument(
    panel: HTMLElement,
    db: Client,
    instrument: InstrumentSummary,
    list: Watchlist,
    onClose: () => void
): () => void {
    let range: Range = savedRange();
    const studies = savedStudies();
    let last: DetailResponse | null = null; // studies redraw from it without another request
    let request = 0; // ignores answers to superseded requests (fast range clicks)
    let shown: Range = range; // the range `last` covers
    let compare: InstrumentSummary[] = []; // in COMPARE_CLASSES order
    const benches = new Map<number, { detail: DetailResponse; range: Range }>(); // drawn only while they match `shown`
    let marked: number[] = []; // the user's prices (instrument-notes.ts)
    let risk: [string, string][] = [];
    const lifetime = new AbortController();

    const back = button(`← ${list.name}`, onClose, "quiet back", { "aria-label": `Back to ${list.name}` });
    const head = el(
        "header",
        { class: "instrument-head" },
        el("div", { class: "crumbs" }, back, el("span", { class: "venue" }, venue(instrument))),
        el("h2", { id: "instrument-title", tabindex: "-1" }, instrument.name)
    );
    const quoteBox = el("div", { class: "quote" }, el("p", { class: "status" }, "Loading prices…"));
    const chartBox = el("div", { class: "chart-box" });
    linkHover(chartBox);
    const trackBox = el("div", { class: "track" });
    const historyBox = el("div", { class: "history" });
    const statsBox = el("div", { class: "stats" });
    const status = statusLine();

    const ranges = toggles(
        "Chart range",
        RANGE_LABELS,
        (r) => r === range,
        (r) => {
            range = r;
            void load();
        }
    );
    const studyToggles = toggles(
        "Chart studies",
        STUDY_LABELS,
        (s) => studies.has(s),
        (s) => {
            if (!studies.delete(s)) studies.add(s);
            redraw();
        }
    );
    studyToggles.group.classList.add("studies", "small");

    // Compare with the catalogue's indices or the list's other instruments, up to three. Opens with the Settings
    // default; choices here are for this view only, like the range and study toggles.
    let candidates: InstrumentSummary[] = list.items.filter((i) => i.id !== instrument.id);
    const picker = choiceMenu("compare-with", (value) => {
        const pick = candidates.find((i) => String(i.id) === value);
        if (!pick || compare.includes(pick) || compare.length >= COMPARE_CLASSES.length) return;
        compare = [...compare, pick];
        syncCompare();
        void loadCompare();
    });
    const chips = el("ul", { class: "compare-chips", "aria-label": "Compared with" });
    function syncCompare(): void {
        const open = candidates.filter((i) => !compare.includes(i));
        picker.setChoices(
            [
                ["", compare.length ? "Add…" : "None"],
                ...open.map((i): [string, string] => [String(i.id), `${i.name} (${i.symbol})`]),
            ],
            ""
        );
        picker.button.disabled = compare.length >= COMPARE_CLASSES.length;
        chips.replaceChildren(
            ...compare.map((c, k) =>
                el(
                    "li",
                    { class: COMPARE_CLASSES[k] },
                    el("span", { class: "key", "aria-hidden": "true" }),
                    c.symbol,
                    button(
                        "×",
                        () => {
                            compare = compare.filter((x) => x !== c);
                            syncCompare();
                            redraw();
                            picker.button.focus();
                        },
                        "quiet drop",
                        { "aria-label": `Stop comparing with ${c.symbol}` }
                    )
                )
            )
        );
    }
    syncCompare();
    listIndices(db)
        .then((indices) => {
            if (lifetime.signal.aborted) return;
            const others = indices.filter((i) => i.id !== instrument.id && !candidates.some((c) => c.id === i.id));
            candidates = [...others, ...candidates];
            const fallback = others.find((i) => i.id === savedCompare());
            if (fallback && !compare.length) compare = [fallback];
            syncCompare();
            if (compare.length) void loadCompare();
        })
        .catch(() => {}); // no indices: the list's instruments can still be compared
    const compareRow = el(
        "div",
        { class: "compare-row" },
        el("span", { id: "compare-with-label", class: "label" }, "Compare with"),
        picker.button,
        picker.pop,
        chips
    );

    // New defaults in Settings apply to the open chart at once; History isn't a default, so it stays as it is.
    addEventListener(
        STUDIES_CHANGED,
        () => {
            const defaults = savedStudies();
            for (const [s] of INDICATORS) {
                if (defaults.has(s)) studies.add(s);
                else studies.delete(s);
            }
            studyToggles.sync();
            redraw();
        },
        { signal: lifetime.signal }
    );

    const money = (currency: string | null) => (v: number | null | undefined, digits?: number) =>
        price(v, currency, instrument.kind, digits);

    panel.replaceChildren(
        head,
        quoteBox,
        el("div", { class: "chart-card" }, chartBox, ranges.group, studyToggles.group, compareRow),
        trackBox,
        historyBox,
        statsBox,
        notesCard(
            db,
            instrument,
            (v) => money(last?.quote.currency ?? null)(v),
            (levels) => {
                marked = levels;
                redraw();
            },
            lifetime.signal
        ),
        status
    );
    panel.setAttribute("aria-labelledby", "instrument-title");

    // A background refresh (`quiet`) doesn't dim the chart, and on failure keeps the last prices on show.
    async function load(quiet = false): Promise<void> {
        const mine = ++request;
        if (!quiet) chartBox.setAttribute("aria-busy", "true");
        void loadCompare(quiet);
        try {
            const detail = await getDetail(db, instrument, range);
            if (mine !== request || lifetime.signal.aborted) return;
            last = detail;
            shown = range;
            status.textContent = "";
            renderQuote(detail);
            redraw();
            renderStats();
        } catch (error) {
            if (mine !== request || quiet) return;
            quoteBox.replaceChildren();
            status.textContent = `Prices aren't available for ${instrument.symbol}: ${errorText(error)}`;
        } finally {
            if (mine === request) chartBox.removeAttribute("aria-busy");
        }
    }

    // The comparisons over the current range: those not yet fetched for it, or all of them on a refresh. Optional:
    // one that fails is left off the chart.
    async function loadCompare(refresh = false): Promise<void> {
        const r = range;
        await Promise.all(
            compare.map(async (c) => {
                if (!refresh && benches.get(c.id)?.range === r) return;
                const detail = await getDetail(db, c, r).catch(() => null);
                if (r !== range || lifetime.signal.aborted) return;
                if (detail) benches.set(c.id, { detail, range: r });
                else status.textContent = `${c.symbol} isn't available to compare with.`;
            })
        );
        redraw();
    }

    // The average true range over daily bars (often cached by the list's own fetch), whatever the chart's range.
    getQuotes(db, [instrument], DAILY_RANGE)
        .then(([d]) => {
            const pts = d ? points(d.series) : [];
            const a = atr(
                pts.map((p) => p.h),
                pts.map((p) => p.l),
                pts.map((p) => p.c)
            ).at(-1);
            const close = pts.at(-1)?.c;
            if (lifetime.signal.aborted || a == null || !close || !d?.series.h) return;
            const m = money(d.quote.currency);
            risk = [
                ["ATR (14 days)", m(a)],
                ["ATR % of price", percent(a / close).replace(/^\+/, "")],
                [`Stop at ${STOP_ATR}× ATR`, m(close - STOP_ATR * a)],
            ];
            renderStats();
        })
        .catch(() => {}); // no daily bars, no risk rows

    function renderStats(): void {
        if (!last) return;
        const m = money(last.quote.currency);
        statsBox.replaceChildren(rangeBars(last, m), ...statsGrid(last, m, risk));
    }

    function renderQuote(d: DetailResponse): void {
        const q = d.quote;
        const dir = direction(q.previousClose, q.price);
        const moved =
            q.price != null && q.previousClose
                ? el(
                      "span",
                      { class: `move ${dir}` },
                      moveBadge(dir),
                      `${percent((q.price - q.previousClose) / q.previousClose)} (${change(q.price - q.previousClose)}) Today`
                  )
                : el("span", { class: "move flat" }, "—");
        const when = q.marketTime
            ? `${q.marketOpen ? "As of" : "Closed:"} ${marketTime(q.marketTime, q.timezone)}`
            : "";
        quoteBox.replaceChildren(
            el("div", { class: "quote-line" }, el("span", { class: "last" }, money(d.quote.currency)(q.price)), moved),
            el("p", { class: "as-of" }, [when, currencyLabel(q.currency, instrument.kind)].filter(Boolean).join(" · "))
        );
    }

    // The chart, its panes, the track record and the history table, from the last answer and the current studies.
    function redraw(): void {
        if (!last) return;
        const d = last;
        // Over a range, colour by the move across it; for one day, by the move since yesterday's close.
        const closes = d.series.c.filter((v): v is number => v != null);
        const dir =
            range === "1d"
                ? direction(d.quote.previousClose, d.quote.price)
                : direction(closes[0] ?? null, closes[closes.length - 1] ?? null);
        chartBox.replaceChildren(
            priceChart(d.series, {
                range,
                previousClose: d.quote.previousClose,
                dir,
                timeZone: d.quote.timezone,
                label: (v, digits) => money(d.quote.currency)(v, digits),
                studies,
                compare: compare.flatMap((c) => {
                    const b = benches.get(c.id);
                    return b && b.range === shown ? [{ symbol: c.symbol, series: b.detail.series }] : [];
                }),
                marked,
            }),
            ...PANE_STUDIES.filter((s) => studies.has(s)).map((s) => studyPane(d.series, s, d.quote.timezone))
        );
        if (studies.has("signals")) {
            const pts = points(d.series);
            const found = signals(
                pts.map((p) => p.c),
                pts.map((p) => p.v),
                d.series.o ? { o: pts.map((p) => p.o), h: pts.map((p) => p.h), l: pts.map((p) => p.l) } : undefined
            );
            trackBox.replaceChildren(
                el("h3", {}, "Signal track record"),
                trackTable(
                    trackRecord(
                        found,
                        pts.map((p) => p.c)
                    ),
                    AHEAD_BARS
                )
            );
        } else trackBox.replaceChildren();
        historyBox.replaceChildren(...(studies.has("history") ? [historyTable(d, money(d.quote.currency))] : []));
    }

    // The panel's prices refresh with the watchlist's, while the tab is visible.
    const refresh = setInterval(() => {
        if (!document.hidden) void load(true);
    }, QUOTE_TTL_MS);
    lifetime.signal.addEventListener("abort", () => clearInterval(refresh));

    void load();
    return () => lifetime.abort();
}
