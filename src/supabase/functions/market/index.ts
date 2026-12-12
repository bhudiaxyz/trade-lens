// Supabase Edge Function (Deno): market data for Trade Lens. The browser can't call data vendors itself (no CORS,
// and keys must stay secret), so this does, through a MarketProvider (../_shared/market/). This file is only HTTP:
// validation, limits, caching and CORS; nothing here is vendor-specific.
//
// POST { instruments: InstrumentRef[], range?, provider? } -> QuotesResponse   (watchlist rows)
// POST { instrument: InstrumentRef, range?, provider? }    -> DetailResponse   (instrument panel)
// POST { search: string, provider? }                       -> SearchResponse   (instruments the catalogue lacks)
//
// Deploy: npx supabase functions deploy market. JWT verification stays on (the default), so only signed-in users
// can call it; it isn't an open proxy.

import { provider } from "../_shared/market/providers.ts";
import {
    type DetailResponse,
    type InstrumentRef,
    MAX_INSTRUMENTS,
    type MarketProvider,
    QUOTE_TTL_MS,
    type QuotesResponse,
    type Range,
    RANGES,
    SEARCH_MAX,
    type SearchResponse,
} from "../_shared/market/types.ts";

const CONCURRENCY = 8; // vendor requests at once
const CACHE_MAX = 2000; // entries, to bound memory on a long-lived instance

const CORS = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
    "access-control-allow-methods": "POST, OPTIONS",
};

const cache = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    // Per instance, to stay well inside vendors' rate limits.
    if (hit && Date.now() - hit.at < QUOTE_TTL_MS) return hit.value as T;
    const value = await load();
    if (cache.size > CACHE_MAX) cache.clear();
    cache.set(key, { at: Date.now(), value });
    return value;
}

const chart = (p: MarketProvider, symbol: string, range: Range) =>
    cached(`${p.id}:chart:${symbol}:${range}`, () => p.chart(symbol, range)).catch(() => null);
const stats = (p: MarketProvider, symbol: string) =>
    cached(`${p.id}:stats:${symbol}`, () => p.stats(symbol)).catch(() => null);

// Runs at most `limit` loads at once.
async function pool<T, R>(items: T[], limit: number, load: (item: T) => Promise<R>): Promise<R[]> {
    const out: R[] = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const i = next++;
            out[i] = await load(items[i]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
}

function isRef(v: unknown): v is InstrumentRef {
    if (!v || typeof v !== "object") return false;
    const r = v as Record<string, unknown>;
    return (
        typeof r.symbol === "string" &&
        (r.symbolAlt === null || typeof r.symbolAlt === "string") &&
        typeof r.exchange === "string" &&
        typeof r.kind === "string"
    );
}

const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
        status,
        headers: {
            ...CORS,
            "content-type": "application/json",
            "cache-control": `private, max-age=${QUOTE_TTL_MS / 1000}`,
        },
    });

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method !== "POST") return reply(405, { error: "POST only" });

    let input: Record<string, unknown>;
    try {
        input = await req.json();
    } catch {
        return reply(400, { error: "Body must be JSON" });
    }

    const p = provider(typeof input.provider === "string" ? input.provider : undefined);
    if (!p) return reply(400, { error: "Unknown provider" });

    const range: Range = RANGES.find((r) => r === input.range) ?? "1d";
    try {
        if (Array.isArray(input.instruments)) {
            const refs = input.instruments;
            if (refs.length > MAX_INSTRUMENTS) return reply(400, { error: `At most ${MAX_INSTRUMENTS} instruments` });
            if (!refs.every(isRef)) return reply(400, { error: "Invalid instrument" });
            const quotes = await pool(refs, CONCURRENCY, (ref) => {
                const symbol = p.resolve(ref);
                return symbol ? chart(p, symbol, range) : Promise.resolve(null);
            });
            return reply(200, { quotes } satisfies QuotesResponse);
        }

        if (isRef(input.instrument)) {
            const symbol = p.resolve(input.instrument);
            if (!symbol) return reply(404, { error: `${p.id} has no symbol for ${input.instrument.symbol}` });
            const [day, ranged, extra] = await Promise.all([
                chart(p, symbol, "1d"),
                range === "1d" ? null : chart(p, symbol, range),
                stats(p, symbol),
            ]);
            if (!day) return reply(404, { error: `No data for ${symbol}` });
            const body: DetailResponse = { quote: day.quote, series: (ranged ?? day).series, stats: extra };
            return reply(200, body);
        }

        if (typeof input.search === "string") {
            const q = input.search.trim();
            if (!q || q.length > SEARCH_MAX) return reply(400, { error: `Search for 1 to ${SEARCH_MAX} characters` });
            const results = await cached(`${p.id}:search:${q.toLowerCase()}`, () => p.search(q));
            return reply(200, { results } satisfies SearchResponse);
        }

        return reply(400, { error: "Send { instruments }, { instrument, range } or { search }" });
    } catch (error) {
        return reply(502, { error: `Market data unavailable: ${error instanceof Error ? error.message : error}` });
    }
});
