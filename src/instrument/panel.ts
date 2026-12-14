// The instrument panel: name and venue, today's price and move, a price chart over a chosen range with studies and
// up to three comparisons, a technical summary, what followed the chart's signals, the price history and its
// seasonality, a grid of key stats with risk from daily bars, and the user's notes and marked prices. Keys 1 to 9 and 0 pick
// the range and c toggles candles. Data comes from the market function (src/data/market.ts); fields a source doesn't
// have are left out.

import type { Client } from "../data/supabase";
import { listIndices, type InstrumentSummary, type Watchlist } from "../data/watchlists";
import { getDetail, getQuotes, QUOTE_TTL_MS, type DetailResponse, type Range } from "../data/market";
import { atr } from "../analysis/indicators";
import { backtest } from "../analysis/backtest";
import { AHEAD_BARS, type Month, seasonality, trackRecord } from "../analysis/performance";
import { INDICATORS, PANE_STUDIES, RANGE_LABELS, type Study, STUDY_GROUPS } from "../common/chart-options";
import { studyPane } from "../charts/panes";
import { priceChart } from "../charts/price";
import { comparePicker } from "../common/compare-picker";
import { linkHover, points, seriesSignals } from "../charts/shared";
import { moveBadge } from "../charts/sparkline";
import { button, el, errorText, fold, statusLine, toggles, typing } from "../common/dom";
import { change, currencyLabel, direction, marketTime, percent, price, venue } from "../common/format";
import { backtestTable, historyTable, rangeBars, seasonTable, statsGrid, summaryCard, trackTable } from "./tables";
import { notesCard } from "./notes";
import {
    benchmarkIn,
    savedCompares,
    savedRange,
    savedStudies,
    savedTimeZone,
    STUDIES_CHANGED,
    COMPARE_CHANGED,
    savedSummaryOpen,
    SUMMARY_CHANGED,
    LOCALE_CHANGED,
    RANGE_CHANGED,
} from "../common/preferences";
import { DAILY_RANGE } from "../lists/quote-rows";
import { setTitle } from "../url";

const STOP_ATR = 2; // a stop this many average true ranges under the price, a common volatility stop

const INDICATORS_TITLE = "Indicators";

// The study toggles start folded on a phone (layout.css's 760px), open elsewhere; a choice holds for the session.
const openFolds = new Set(matchMedia("(max-width: 760px)").matches ? [] : [INDICATORS_TITLE]);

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
    let summaryOpen = savedSummaryOpen(); // folding the summary on this chart changes it, not the saved one
    let last: DetailResponse | null = null; // studies redraw from it without another request
    let request = 0; // ignores answers to superseded requests (fast range clicks)
    let shown: Range = range; // the range `last` covers
    let compare: InstrumentSummary[] = []; // in COMPARE_CLASSES order
    const benches = new Map<number, { detail: DetailResponse; range: Range }>(); // drawn only while they match `shown`
    let marked: number[] = []; // the user's prices (notes.ts)
    let risk: [string, string][] = [];
    let season: Month[] | null = null; // fetched the first time Seasonality is on
    let seasonAsked = false;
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
    const summaryBox = el("div", { class: "summary-box" });
    const trackBox = el("div", { class: "track" });
    const seasonBox = el("div", { class: "track" });
    const historyBox = el("div", { class: "history" });
    const statsBox = el("div", { class: "stats" });
    const statsFold = fold("Price summary", true, statsBox);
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
    // A labelled row of toggles per group of studies (common/chart-options.ts), each with its full name as a tooltip.
    const studyGroups = STUDY_GROUPS.map(({ title, studies: items }) => {
        const row = toggles(
            title,
            items.map((i): [Study, string] => [i.study, i.label]),
            (s) => studies.has(s),
            (s) => {
                if (!studies.delete(s)) studies.add(s);
                showOn();
                redraw();
            }
        );
        row.group.classList.add("small");
        items.forEach((item, i) => row.group.children[i].setAttribute("title", item.name));
        return {
            ...row,
            element: el("div", { class: "study-group" }, el("span", { class: "label" }, title), row.group),
        };
    });
    // Folded under a title that lists what's on, so a folded row still says what the chart shows.
    const onText = el("span", { class: "on" });
    const showOn = () => {
        const on = STUDY_GROUPS.flatMap((g) => g.studies.filter((i) => studies.has(i.study)).map((i) => i.label));
        onText.textContent = on.length ? on.join(", ") : "None on";
    };
    const studiesFold = fold(
        INDICATORS_TITLE,
        openFolds,
        el("div", { class: "studies" }, ...studyGroups.map((g) => g.element))
    );
    studiesFold.firstElementChild?.append(onText);
    showOn();
    const studyToggles = {
        sync: () => {
            studyGroups.forEach((g) => g.sync());
            showOn();
        },
    };

    // Compare with the catalogue's indices or the list's other instruments, up to three (comparePicker). Opens with
    // Settings' defaults; choices here are for this view only, like the range and study toggles.
    let candidates: InstrumentSummary[] = list.items.filter((i) => i.id !== instrument.id);
    const compareWith = comparePicker("compare-with", (picked) => {
        compare = picked;
        redraw();
        void loadCompare();
    });
    // Settings' default comparisons that this chart can show (not the instrument itself), in their order.
    const defaults = () =>
        savedCompares().flatMap((id) => candidates.find((i) => i.id === id && i.id !== instrument.id) ?? []);
    const syncCompare = () => compareWith.set(candidates, compare);
    syncCompare();
    const indicesIn = listIndices(db).catch(() => [] as InstrumentSummary[]);
    indicesIn
        .then((indices) => {
            if (lifetime.signal.aborted) return;
            const others = indices.filter((i) => i.id !== instrument.id && !candidates.some((c) => c.id === i.id));
            candidates = [...others, ...candidates];
            if (!compare.length) compare = defaults();
            syncCompare();
            if (compare.length) void loadCompare();
        })
        .catch(() => {}); // no indices: the list's instruments can still be compared, and the summary has no beta
    const compareRow = el(
        "div",
        { class: "compare-row" },
        el("span", { id: "compare-with-label", class: "label" }, "Compare with"),
        compareWith.button,
        compareWith.pop,
        compareWith.chips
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
    addEventListener(
        RANGE_CHANGED,
        () => {
            range = savedRange();
            ranges.sync();
            void load();
        },
        { signal: lifetime.signal }
    );
    // New default comparisons replace the chart's, and the first is the summary's new benchmark.
    addEventListener(
        COMPARE_CHANGED,
        () => {
            compare = defaults();
            syncCompare();
            void loadCompare();
            redraw();
            loadSummary();
        },
        { signal: lifetime.signal }
    );
    // New open sections for the technical summary replace the ones folded on this chart.
    addEventListener(
        SUMMARY_CHANGED,
        () => {
            summaryOpen = savedSummaryOpen();
            loadSummary();
        },
        { signal: lifetime.signal }
    );
    // The time zone or date format changed: the quote line, the chart's readout and the tables follow.
    addEventListener(
        LOCALE_CHANGED,
        () => {
            if (last) renderQuote(last);
            renderStats();
            redraw();
        },
        { signal: lifetime.signal }
    );

    const money = (currency: string | null) => (v: number | null | undefined, digits?: number) =>
        price(v, currency, instrument.kind, digits);

    panel.replaceChildren(
        head,
        quoteBox,
        el("div", { class: "chart-card" }, chartBox, ranges.group, studiesFold, compareRow),
        summaryBox,
        trackBox,
        seasonBox,
        historyBox,
        statsFold,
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
        let fetched = false;
        await Promise.all(
            compare.map(async (c) => {
                if (!refresh && benches.get(c.id)?.range === r) return;
                const detail = await getDetail(db, c, r).catch(() => null);
                if (r !== range || lifetime.signal.aborted) return;
                if (!detail) return void (status.textContent = `${c.symbol} isn't available to compare with.`);
                benches.set(c.id, { detail, range: r });
                fetched = true;
            })
        );
        if (fetched) redraw();
    }

    // From daily bars (often cached by the list's own fetch), whatever the chart's range: the technical summary,
    // with beta and correlation against the benchmark, and the risk rows from the average true range. Again when
    // Settings' comparison (the benchmark) changes.
    function loadSummary(): void {
        indicesIn
            .then((indices) => {
                const bench = benchmarkIn(indices.filter((i) => i.id !== instrument.id));
                return getQuotes(db, bench ? [instrument, bench] : [instrument], DAILY_RANGE).then((bars) => ({
                    bars,
                    bench,
                }));
            })
            .then(({ bars: [d, b], bench }) => {
                const pts = d ? points(d.series) : [];
                if (lifetime.signal.aborted || !d || pts.length < 2) return;
                const benchPts = b ? points(b.series) : [];
                summaryBox.replaceChildren(
                    summaryCard(
                        pts,
                        d.quote,
                        bench && benchPts.length > 1 ? { symbol: bench.symbol, pts: benchPts } : null,
                        seriesSignals(d.series, pts),
                        summaryOpen
                    )
                );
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
            .catch(() => {}); // no daily bars, no summary or risk rows
    }
    loadSummary();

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
            ? `${q.marketOpen ? "As of" : "Closed:"} ${marketTime(q.marketTime, q.timezone, savedTimeZone())}`
            : "";
        // The tab's title carries the price, so it can be watched from another tab.
        const pct = q.price != null && q.previousClose ? percent((q.price - q.previousClose) / q.previousClose) : "";
        setTitle(`${instrument.symbol} ${money(q.currency)(q.price)} ${pct}`.trim(), list.name);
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
        // The points and signals once, for the chart, its panes and the track record.
        const pts = points(d.series);
        const found = studies.has("signals") ? seriesSignals(d.series, pts) : [];
        const shared = compare.flatMap((c) => {
            const b = benches.get(c.id);
            return b && b.range === shown ? [{ symbol: c.symbol, series: b.detail.series }] : [];
        });
        const first = shared[0] ? { symbol: shared[0].symbol, pts: points(shared[0].series) } : null;
        const dir =
            range === "1d"
                ? direction(d.quote.previousClose, d.quote.price)
                : direction(closes[0] ?? null, closes[closes.length - 1] ?? null);
        chartBox.replaceChildren(
            priceChart(d.series, pts, {
                range,
                previousClose: d.quote.previousClose,
                dir,
                timeZone: d.quote.timezone,
                label: (v, digits) => money(d.quote.currency)(v, digits),
                studies,
                compare: shared,
                marked,
                marks: found,
            }),
            ...PANE_STUDIES.filter((s) => studies.has(s)).map((s) => studyPane(pts, s, d.quote.timezone, first))
        );
        if (studies.has("signals")) {
            trackBox.replaceChildren(
                el("h3", {}, "Signal track record"),
                trackTable(
                    trackRecord(
                        found,
                        pts.map((p) => p.c)
                    ),
                    AHEAD_BARS
                ),
                el("h3", {}, "Signal backtest"),
                backtestTable(
                    backtest(
                        found,
                        pts.map((p) => p.o),
                        pts.map((p) => p.c)
                    ),
                    pts.length ? pts[pts.length - 1].c / pts[0].c - 1 : 0
                )
            );
        } else trackBox.replaceChildren();
        // Seasonality needs the long history in monthly bars, fetched once, when it's first switched on.
        if (studies.has("seasonality") && !seasonAsked) {
            seasonAsked = true;
            seasonBox.replaceChildren(el("p", { class: "hint" }, "Loading monthly prices…"));
            getQuotes(db, [instrument], "max")
                .then(([m]) => {
                    const pts = m ? points(m.series) : [];
                    season = seasonality(
                        pts.map((p) => p.t),
                        pts.map((p) => p.c)
                    );
                })
                .catch(() => (season = []))
                .finally(() => !lifetime.signal.aborted && redraw());
        }
        seasonBox.replaceChildren(
            ...(studies.has("seasonality") && season
                ? [el("h3", {}, "Seasonality"), seasonTable(season)]
                : studies.has("seasonality")
                  ? [el("p", { class: "hint" }, "Loading monthly prices…")]
                  : [])
        );
        historyBox.replaceChildren(...(studies.has("history") ? [historyTable(d, money(d.quote.currency))] : []));
    }

    // Keys for the chart, outside text fields and dialogs: 1 to 9 and 0 (the number row) pick a range (1D to MAX), c switches candles.
    addEventListener(
        "keydown",
        (event) => {
            if (
                typing(event) ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                document.querySelector("dialog[open]")
            )
                return;
            const pick = RANGE_LABELS[(Number(event.key) + 9) % 10]; // 1 is the first, 0 the tenth
            if (pick && /^[0-9]$/.test(event.key)) {
                range = pick[0];
                ranges.sync();
                void load();
            } else if (event.key === "c") {
                if (!studies.delete("candles")) studies.add("candles");
                studyToggles.sync();
                redraw();
            }
        },
        { signal: lifetime.signal }
    );

    // The panel's prices refresh with the watchlist's, while the tab is visible.
    const refresh = setInterval(() => {
        if (!document.hidden) void load(true);
    }, QUOTE_TTL_MS);
    lifetime.signal.addEventListener("abort", () => clearInterval(refresh));

    void load();
    return () => lifetime.abort();
}
