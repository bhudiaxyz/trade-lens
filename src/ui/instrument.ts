// The instrument panel: name and venue, today's price and move, a price chart over a chosen range with studies and
// an optional benchmark, the price history and a grid of key stats. Data comes from the market function
// (src/data/market.ts); fields a source doesn't have are left out.

import type { Client } from "../data/supabase";
import { listIndices, type InstrumentSummary } from "../data/watchlists";
import { getDetail, QUOTE_TTL_MS, type DetailResponse, type Range } from "../data/market";
import { INDICATORS, PANE_STUDIES, RANGE_LABELS, STUDY_LABELS } from "./chart-options";
import { studyPane } from "./charts/panes";
import { priceChart } from "./charts/price";
import { linkHover } from "./charts/shared";
import { moveBadge } from "./charts/sparkline";
import { el, errorText } from "./dom";
import { choiceMenu } from "./choice-menu";
import { change, currencyLabel, direction, marketTime, percent, price, venue } from "./format";
import { historyTable, statsGrid } from "./instrument-tables";
import { saveCompare, savedCompare, savedRange, savedStudies, STUDIES_CHANGED } from "./preferences";

// A row of toggle buttons; `isOn` decides each one's aria-pressed, `sync` re-reads them all.
function toggles<T>(
    label: string,
    items: readonly [T, string][],
    isOn: (value: T) => boolean,
    onClick: (value: T) => void
): { group: HTMLElement; sync: () => void } {
    const buttons = items.map(([value, text]) => {
        const b = el("button", { type: "button", class: "quiet" }, text);
        b.addEventListener("click", () => {
            onClick(value);
            sync();
        });
        return b;
    });
    const sync = () => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(isOn(items[i][0]))));
    sync();
    return { group: el("div", { class: "ranges", role: "group", "aria-label": label }, ...buttons), sync };
}

// Renders the panel into `panel`; returns a function that releases what it holds (call it when the panel closes or
// shows another instrument).
export function renderInstrument(
    panel: HTMLElement,
    db: Client,
    instrument: InstrumentSummary,
    listName: string,
    onClose: () => void
): () => void {
    let range: Range = savedRange();
    const studies = savedStudies();
    let last: DetailResponse | null = null; // studies redraw from it without another request
    let request = 0; // ignores answers to superseded requests (fast range clicks)
    let shown: Range = range; // the range `last` covers
    let compare: InstrumentSummary | null = null;
    let bench: { detail: DetailResponse; range: Range } | null = null; // drawn only while it matches `shown`
    const lifetime = new AbortController();

    const back = el(
        "button",
        { type: "button", class: "quiet back", "aria-label": `Back to ${listName}` },
        `← ${listName}`
    );
    back.addEventListener("click", onClose);
    const head = el(
        "header",
        { class: "instrument-head" },
        el("div", { class: "crumbs" }, back, el("span", { class: "venue" }, venue(instrument))),
        el("h2", { id: "instrument-title", tabindex: "-1" }, instrument.name)
    );
    const quoteBox = el("div", { class: "quote" }, el("p", { class: "status" }, "Loading prices…"));
    const chartBox = el("div", { class: "chart-box" });
    linkHover(chartBox);
    const historyBox = el("div", { class: "history" });
    const statsBox = el("div", { class: "stats" });
    const status = el("p", { class: "status", role: "status", "aria-live": "polite" });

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
    studyToggles.group.classList.add("studies");

    // Compare with an index: the catalogue's, less this one; the choice carries over to the next chart.
    const NONE: [string, string] = ["", "None"];
    let indices: InstrumentSummary[] = [];
    const picker = choiceMenu("compare-with", lifetime.signal, (value) => {
        compare = indices.find((i) => String(i.id) === value) ?? null;
        saveCompare(compare?.id ?? null);
        void loadCompare();
    });
    picker.setChoices([NONE], "");
    listIndices(db)
        .then((list) => {
            if (lifetime.signal.aborted) return;
            indices = list.filter((i) => i.id !== instrument.id);
            compare = indices.find((i) => i.id === savedCompare()) ?? null;
            picker.setChoices(
                [NONE, ...indices.map((i): [string, string] => [String(i.id), `${i.name} (${i.symbol})`])],
                compare ? String(compare.id) : ""
            );
            if (compare) void loadCompare();
        })
        .catch(() => {}); // no list, no comparison; the chart is unaffected
    const compareRow = el(
        "div",
        { class: "compare-row" },
        el("span", { id: "compare-with-label", class: "label" }, "Compare with"),
        picker.button,
        picker.pop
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

    panel.replaceChildren(
        head,
        quoteBox,
        el("div", { class: "chart-card" }, chartBox, ranges.group, studyToggles.group, compareRow),
        historyBox,
        statsBox,
        status
    );
    panel.setAttribute("aria-labelledby", "instrument-title");

    // A background refresh (`quiet`) doesn't dim the chart, and on failure keeps the last prices on show.
    async function load(quiet = false): Promise<void> {
        const mine = ++request;
        if (!quiet) chartBox.setAttribute("aria-busy", "true");
        void loadCompare();
        try {
            const detail = await getDetail(db, instrument, range);
            if (mine !== request || lifetime.signal.aborted) return;
            last = detail;
            shown = range;
            status.textContent = "";
            renderQuote(detail);
            redraw();
            statsBox.replaceChildren(...statsGrid(detail, money(detail)));
        } catch (error) {
            if (mine !== request || quiet) return;
            quoteBox.replaceChildren();
            status.textContent = `Prices aren't available for ${instrument.symbol}: ${errorText(error)}`;
        } finally {
            if (mine === request) chartBox.removeAttribute("aria-busy");
        }
    }

    // The benchmark over the current range. It's optional: if it fails, the chart goes on without it.
    async function loadCompare(): Promise<void> {
        const target = compare;
        const r = range;
        if (!target) {
            bench = null;
            return redraw();
        }
        const detail = await getDetail(db, target, r).catch(() => null);
        if (target !== compare || r !== range || lifetime.signal.aborted) return;
        bench = detail ? { detail, range: r } : null;
        if (!detail) status.textContent = `${target.symbol} isn't available to compare with.`;
        redraw();
    }

    const money = (d: DetailResponse) => (v: number | null | undefined, digits?: number) =>
        price(v, d.quote.currency, instrument.kind, digits);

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
            el("div", { class: "quote-line" }, el("span", { class: "last" }, money(d)(q.price)), moved),
            el("p", { class: "as-of" }, [when, currencyLabel(q.currency, instrument.kind)].filter(Boolean).join(" · "))
        );
    }

    // The chart, its panes and the history table, from the last answer and the current studies.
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
                label: (v, digits) => money(d)(v, digits),
                studies,
                compare:
                    compare && bench && bench.range === shown
                        ? { symbol: compare.symbol, series: bench.detail.series }
                        : null,
            }),
            ...PANE_STUDIES.filter((s) => studies.has(s)).map((s) => studyPane(d.series, s, d.quote.timezone))
        );
        historyBox.replaceChildren(...(studies.has("history") ? [historyTable(d, money(d))] : []));
    }

    // The panel's prices refresh with the watchlist's, while the tab is visible.
    const refresh = setInterval(() => {
        if (!document.hidden) void load(true);
    }, QUOTE_TTL_MS);
    lifetime.signal.addEventListener("abort", () => clearInterval(refresh));

    void load();
    return () => lifetime.abort();
}
