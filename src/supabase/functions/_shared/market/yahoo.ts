// Yahoo Finance provider. Unofficial endpoints: they can change or rate-limit without notice, and Yahoo's terms
// don't cover reuse, so this is for personal use.
//   chart:   v8/finance/chart, no session needed.
//   stats:   v10/finance/quoteSummary, which needs a session cookie and a matching "crumb".
//   search:  v1/finance/search, no session needed.

import type {
    Found,
    FoundKind,
    InstrumentRef,
    MarketEvent,
    MarketProvider,
    Quote,
    Range,
    Series,
    Stats,
} from "./types.ts";

const CHART = "https://query1.finance.yahoo.com/v8/finance/chart/";

const SUMMARY = "https://query2.finance.yahoo.com/v10/finance/quoteSummary/";

const CRUMB = "https://query2.finance.yahoo.com/v1/test/getcrumb";

const COOKIE_PAGE = "https://fc.yahoo.com";

const SEARCH = "https://query2.finance.yahoo.com/v1/finance/search";

const UA = { "user-agent": "Mozilla/5.0 (compatible; TradeLens/0.1)" };

const SYMBOL = /^[A-Z0-9^.=\-]{1,20}$/;

const THREE_YEARS_S = 3 * 365.25 * 86_400; // Yahoo's chart has no 3y range, so 3y asks for this span by its dates

const INTERVAL: Record<Range, string> = {
    "1d": "5m",
    "5d": "15m",
    "1mo": "60m",
    "6mo": "1d",
    ytd: "1d",
    "1y": "1d",
    "2y": "1d",
    "3y": "1d",
    "5y": "1wk",
    max: "1mo",
};

// Yahoo's quoteType; anything else (news, options chains, ...) is skipped.
const KINDS: Record<string, FoundKind> = {
    EQUITY: "stock",
    ETF: "etf",
    INDEX: "index",
    MUTUALFUND: "fund",
    CURRENCY: "currency",
    CRYPTOCURRENCY: "crypto",
    FUTURE: "future",
    OPTION: "option",
};

let session: { cookie: string; crumb: string; at: number } | null = null;

export const yahoo: MarketProvider = {
    id: "yahoo",

    resolve(ref: InstrumentRef): string | null {
        const symbol = ref.symbolAlt ?? ref.symbol;
        return SYMBOL.test(symbol) ? symbol : null;
    },

    async chart(symbol: string, range: Range) {
        const now = Date.now() / 1000;
        const span =
            range === "3y" ? `period1=${Math.round(now - THREE_YEARS_S)}&period2=${Math.round(now)}` : `range=${range}`;
        const url = `${CHART}${encodeURIComponent(symbol)}?${span}&interval=${INTERVAL[range]}&includePrePost=false&events=div%7Csplit`;
        const res = await fetch(url, { headers: UA });
        if (!res.ok) {
            await res.body?.cancel();
            console.warn(`yahoo chart ${symbol}: HTTP ${res.status}`);
            return null;
        }
        const r = obj(arr(obj(obj(await res.json()).chart).result)[0]);
        if (!r.meta) return null;
        const m = obj(r.meta);
        const q = obj(arr(obj(r.indicators).quote)[0]);
        const t = arr(r.timestamp).map(num);
        if (t.some((v) => v === null)) return null;
        const times = t as number[];
        const period = obj(obj(m.currentTradingPeriod).regular);
        const [start, end] = [num(period.start), num(period.end)];
        const column = (name: string) => {
            const values = arr(q[name]);
            return times.map((_, i) => num(values[i]));
        };
        const quote: Quote = {
            name: str(m.longName) ?? str(m.shortName) ?? symbol,
            currency: str(m.currency),
            exchange: str(m.fullExchangeName) ?? str(m.exchangeName),
            timezone: str(m.exchangeTimezoneName),
            price: num(m.regularMarketPrice),
            // With range=1d, previousClose is yesterday's close; chartPreviousClose is the close before the range.
            previousClose: num(m.previousClose) ?? num(m.chartPreviousClose),
            marketTime: num(m.regularMarketTime),
            marketOpen: start !== null && end !== null && now >= start && now < end,
            open: range === "1d" ? (column("open").find((v) => v !== null) ?? null) : null,
            dayHigh: num(m.regularMarketDayHigh),
            dayLow: num(m.regularMarketDayLow),
            volume: num(m.regularMarketVolume),
            fiftyTwoWeekHigh: num(m.fiftyTwoWeekHigh),
            fiftyTwoWeekLow: num(m.fiftyTwoWeekLow),
        };
        const series: Series = {
            t: times,
            c: column("close"),
            v: column("volume"),
            o: column("open"),
            h: column("high"),
            l: column("low"),
            events: events(obj(r.events)),
        };
        return { quote, series };
    },

    async stats(symbol: string): Promise<Stats | null> {
        const s = await yahooSession();
        if (!s) return null;
        const modules = "summaryDetail,defaultKeyStatistics,assetProfile,calendarEvents";
        const url = `${SUMMARY}${encodeURIComponent(symbol)}?modules=${modules}&crumb=${encodeURIComponent(s.crumb)}`;
        const res = await fetch(url, { headers: { ...UA, cookie: s.cookie } });
        if (res.status === 401 || res.status === 403) session = null; // stale crumb: get a new one next time
        if (!res.ok) {
            await res.body?.cancel();
            console.warn(`yahoo stats ${symbol}: HTTP ${res.status}`);
            return null;
        }
        const r = obj(arr(obj(obj(await res.json()).quoteSummary).result)[0]);
        if (!Object.keys(r).length) return null;
        const sd = obj(r.summaryDetail);
        const ks = obj(r.defaultKeyStatistics);
        const raw = (v: unknown) => num(obj(v).raw); // Yahoo wraps numbers as { raw, fmt }
        return {
            marketCap: raw(sd.marketCap),
            averageVolume: raw(sd.averageVolume),
            dividendYield: raw(sd.dividendYield),
            lastDividend: raw(ks.lastDividendValue),
            exDividendDate: raw(sd.exDividendDate),
            trailingPE: raw(sd.trailingPE),
            eps: raw(ks.trailingEps),
            beta: raw(sd.beta),
            sharesOutstanding: raw(ks.sharesOutstanding),
            employees: num(obj(r.assetProfile).fullTimeEmployees),
            earningsDate: raw(arr(obj(obj(r.calendarEvents).earnings).earningsDate)[0]),
        };
    },

    async search(query: string): Promise<Found[]> {
        const url = `${SEARCH}?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0&listsCount=0`;
        const res = await fetch(url, { headers: UA });
        if (!res.ok) {
            await res.body?.cancel();
            console.warn(`yahoo search: HTTP ${res.status}`);
            return [];
        }
        return arr(obj(await res.json()).quotes).flatMap((v) => {
            const q = obj(v);
            const symbol = str(q.symbol);
            const kind = KINDS[str(q.quoteType) ?? ""];
            // SYMBOL also keeps the row inside trade_lens.instrument's uppercase, 40-character symbol check.
            if (!symbol || !kind || !SYMBOL.test(symbol)) return [];
            const name = (str(q.longname) ?? str(q.shortname) ?? symbol).slice(0, 200);
            return [{ symbol, name, exchange: (str(q.exchange) ?? "").toUpperCase().slice(0, 20), kind }];
        });
    },
};

// Yahoo's payloads are unversioned, so every field is read through these and checked.
type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

// The chart's events: { dividends: { <unix>: { date, amount } }, splits: { <unix>: { date, numerator, denominator } } }.
function events(e: Obj): MarketEvent[] {
    const out: MarketEvent[] = [];
    for (const v of Object.values(obj(e.dividends))) {
        const [t, amount] = [num(obj(v).date), num(obj(v).amount)];
        if (t !== null && amount !== null) out.push({ t, kind: "dividend", amount });
    }
    for (const v of Object.values(obj(e.splits))) {
        const [t, n, d] = [num(obj(v).date), num(obj(v).numerator), num(obj(v).denominator)];
        if (t !== null && n !== null && d !== null) out.push({ t, kind: "split", ratio: `${n}:${d}` });
    }
    return out.sort((a, b) => a.t - b.t);
}

async function yahooSession(): Promise<{ cookie: string; crumb: string } | null> {
    if (session && Date.now() - session.at < 30 * 60_000) return session;
    const page = await fetch(COOKIE_PAGE, { headers: UA, redirect: "manual" });
    await page.body?.cancel();
    const cookie = page.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
    if (!cookie) return null;
    const res = await fetch(CRUMB, { headers: { ...UA, cookie } });
    const crumb = (await res.text()).trim();
    if (!res.ok || !crumb || crumb.includes("<")) {
        console.warn(`yahoo crumb: HTTP ${res.status}`);
        return null;
    }
    session = { cookie, crumb, at: Date.now() };
    return session;
}
