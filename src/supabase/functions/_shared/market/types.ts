// The market-data contract between the `market` Edge Function, its providers (yahoo.ts, ...) and the browser
// (src/data/market.ts imports these types). Plain TypeScript, no Deno or DOM APIs, so both sides can import it.

// Limits both sides rely on: the function refuses larger batches, and caches (as does the browser) for this long.
export const MAX_INSTRUMENTS = 50;

export const QUOTE_TTL_MS = 60_000;

export type Range = "1d" | "5d" | "1mo" | "6mo" | "ytd" | "1y" | "5y" | "max";

// How the app identifies an instrument (trade_lens.instrument); each provider maps it to its own symbol.
export interface InstrumentRef {
    symbol: string; // market-preferred: AAPL, SPX, UKX
    symbolAlt: string | null; // Yahoo form where it differs: ^GSPC, BP.L
    exchange: string; // NASDAQ, LSE, ... or ''
    kind: string; // stock, index, ...
}

export interface Series {
    t: number[]; // unix seconds
    c: (number | null)[]; // close; null where the provider has a gap
    v: (number | null)[]; // volume
}

export interface Quote {
    name: string;
    currency: string | null; // ISO 4217, or GBp for pence
    exchange: string | null;
    timezone: string | null; // IANA, for time labels
    price: number | null;
    previousClose: number | null;
    marketTime: number | null; // unix seconds of the last price
    marketOpen: boolean;
    open: number | null;
    dayHigh: number | null;
    dayLow: number | null;
    volume: number | null;
    fiftyTwoWeekHigh: number | null;
    fiftyTwoWeekLow: number | null;
}

// Fundamentals; any field a provider doesn't have is null.
export interface Stats {
    marketCap: number | null;
    averageVolume: number | null;
    dividendYield: number | null; // fraction: 0.008 is 0.80%
    lastDividend: number | null;
    exDividendDate: number | null; // unix seconds
    trailingPE: number | null;
    eps: number | null;
    beta: number | null;
    sharesOutstanding: number | null;
    employees: number | null;
}

export interface MarketProvider {
    readonly id: string;
    // The provider's symbol for an instrument, or null if it can't price it. The result goes into the provider's
    // URLs, so it must be validated here.
    resolve(ref: InstrumentRef): string | null;
    chart(symbol: string, range: Range): Promise<{ quote: Quote; series: Series } | null>;
    stats(symbol: string): Promise<Stats | null>;
}

// Requests and responses of the `market` function.
export type MarketRequest =
    | { instruments: InstrumentRef[]; range?: Range; provider?: string } // watchlist rows: quote and series each (1d unless range)
    | { instrument: InstrumentRef; range?: Range; provider?: string };

// instrument panel

export interface QuotesResponse {
    quotes: ({ quote: Quote; series: Series } | null)[]; // same order as the request
}

export interface DetailResponse {
    quote: Quote; // today's
    series: Series; // for the requested range
    stats: Stats | null;
}

export const RANGES: readonly Range[] = ["1d", "5d", "1mo", "6mo", "ytd", "1y", "5y", "max"];
