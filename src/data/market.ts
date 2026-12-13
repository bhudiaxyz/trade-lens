// Market data via the `market` Edge Function (src/supabase/functions/market), which talks to the vendors. The request
// and response types are the function's own (_shared/market/types.ts), so the two sides can't drift apart.

import type { Client } from "./supabase";

import type { Database } from "./database.types";

import {
    type DetailResponse,
    type Found,
    type InstrumentRef,
    MAX_INSTRUMENTS,
    type MarketEvent,
    type MarketRequest,
    type Quote,
    QUOTE_TTL_MS,
    type QuotesResponse,
    type Range,
    SEARCH_MAX,
    type SearchResponse,
    type Series,
    type Stats,
} from "../supabase/functions/_shared/market/types";

export type { DetailResponse, Found, MarketEvent, Quote, Range, Series, Stats };

export { QUOTE_TTL_MS };

export type Priced = { quote: Quote; series: Series };

type Ref = Pick<Database["trade_lens"]["Tables"]["instrument"]["Row"], "symbol" | "symbol_alt" | "exchange" | "kind">;

// The quote and price series (today's, unless `range`) for each instrument, in the same order; null where the source
// has nothing.
// Cached for a minute, matching the function's own cache, so switching watchlists doesn't refetch.
const recent = new Map<string, { at: number; value: Priced | null }>();

const ref = (i: Ref): InstrumentRef => ({
    symbol: i.symbol,
    symbolAlt: i.symbol_alt,
    exchange: i.exchange,
    kind: i.kind,
});

async function call<T>(db: Client, body: MarketRequest): Promise<T> {
    const { data, error } = await db.functions.invoke<T>("market", { body });
    if (error) throw error;
    if (!data) throw new Error("Market data came back empty.");
    return data;
}

const key = (i: Ref, range: Range) => `${i.symbol}|${i.exchange}|${range}`;

export async function getQuotes(db: Client, instruments: Ref[], range: Range = "1d"): Promise<(Priced | null)[]> {
    const now = Date.now();
    const stale = instruments.filter((i) => (recent.get(key(i, range))?.at ?? 0) < now - QUOTE_TTL_MS);
    for (let start = 0; start < stale.length; start += MAX_INSTRUMENTS) {
        const batch = stale.slice(start, start + MAX_INSTRUMENTS);
        const { quotes } = await call<QuotesResponse>(db, { instruments: batch.map(ref), range });
        batch.forEach((i, n) => recent.set(key(i, range), { at: now, value: quotes[n] ?? null }));
    }
    return instruments.map((i) => recent.get(key(i, range))?.value ?? null);
}

// The market provider's matches, for when the catalogue has none.
export async function searchMarket(db: Client, query: string): Promise<Found[]> {
    const q = query.trim().slice(0, SEARCH_MAX);
    return q ? (await call<SearchResponse>(db, { search: q })).results : [];
}

export function getDetail(db: Client, instrument: Ref, range: Range): Promise<DetailResponse> {
    return call<DetailResponse>(db, { instrument: ref(instrument), range });
}
