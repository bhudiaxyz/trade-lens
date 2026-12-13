// Watchlist and catalogue queries: the signed-in user's watchlists and their items, the curated catalogue
// watchlists everyone shares, and instrument search (adding the market provider's finds to the catalogue).

import type { Client } from "./supabase";

import type { Database } from "./database.types";

import type { Found } from "./market";

export const WATCHLIST_NAME_MAX = 80; // the CHECK on watchlist.name in db/schema.sql

const SEARCH_LIMIT = 20;

const SUMMARY = "id, symbol, symbol_alt, name, kind, exchange";

export type Instrument = Database["trade_lens"]["Tables"]["instrument"]["Row"];

export type InstrumentSummary = Pick<Instrument, "id" | "symbol" | "symbol_alt" | "name" | "kind" | "exchange">;

export interface Watchlist {
    id: number;
    slug: string | null; // a curated catalogue watchlist's, read only; null for the user's own
    name: string;
    items: InstrumentSummary[];
}

// Row-level security returns only the signed-in user's watchlists, so there's no user filter here.
export async function listWatchlists(db: Client): Promise<Watchlist[]> {
    const { data, error } = await db
        .from("watchlist")
        .select(`id, name, watchlist_item(added_at, instrument(${SUMMARY}))`)
        .order("name");
    if (error) throw error;
    return data.map((w) => ({
        id: w.id,
        slug: null,
        name: w.name,
        items: w.watchlist_item.map((item) => item.instrument).sort((a, b) => a.symbol.localeCompare(b.symbol)),
    }));
}

// The curated lists, in their editors' order, items too. Row-level security returns only the active ones.
export async function listCatalogueWatchlists(db: Client): Promise<Watchlist[]> {
    const { data, error } = await db
        .from("catalogue_watchlist")
        .select(`id, slug, name, catalogue_watchlist_item(sort_order, instrument(${SUMMARY}))`)
        .order("sort_order");
    if (error) throw error;
    return data.map((w) => ({
        id: w.id,
        slug: w.slug,
        name: w.name,
        items: [...w.catalogue_watchlist_item].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.instrument),
    }));
}

export async function createWatchlist(db: Client, name: string): Promise<void> {
    const { error } = await db.from("watchlist").insert({ name: name.trim() });
    if (error) throw error;
}

export async function renameWatchlist(db: Client, id: number, name: string): Promise<void> {
    const { error } = await db.from("watchlist").update({ name: name.trim() }).eq("id", id);
    if (error) throw error;
}

// Its items go with it (ON DELETE CASCADE).
export async function deleteWatchlist(db: Client, id: number): Promise<void> {
    const { error } = await db.from("watchlist").delete().eq("id", id);
    if (error) throw error;
}

export async function addToWatchlist(db: Client, watchlistId: number, instrumentId: number): Promise<void> {
    const { error } = await db
        .from("watchlist_item")
        .upsert({ watchlist_id: watchlistId, instrument_id: instrumentId }, { ignoreDuplicates: true });
    if (error) throw error;
}

export async function removeFromWatchlist(db: Client, watchlistId: number, instrumentId: number): Promise<void> {
    const { error } = await db
        .from("watchlist_item")
        .delete()
        .match({ watchlist_id: watchlistId, instrument_id: instrumentId });
    if (error) throw error;
}

// The catalogue's indices, for comparing an instrument against one.
export async function listIndices(db: Client): Promise<InstrumentSummary[]> {
    const { data, error } = await db.from("instrument").select(SUMMARY).eq("kind", "index").order("symbol");
    if (error) throw error;
    return data;
}

// Symbol prefix or name substring. The query goes into a PostgREST filter string, where , ( ) and the
// LIKE wildcards are syntax, so only plain symbol and name characters are kept.
export async function searchInstruments(db: Client, query: string): Promise<InstrumentSummary[]> {
    const q = query.replace(/[^\p{L}\p{N} .^&'-]/gu, "").trim();
    if (!q) return [];
    const { data, error } = await db
        .from("instrument")
        .select(SUMMARY)
        .or(`symbol.ilike.${q}*,symbol_alt.ilike.${q}*,name.ilike.*${q}*`)
        .order("symbol")
        .limit(SEARCH_LIMIT);
    if (error) throw error;
    return data;
}

// A market provider's search hit as a catalogue instrument, added the first time anyone picks it, under the
// provider's symbol. A row that already has that symbol as its symbol_alt (BP.L for BP) is used instead.
export async function catalogueFound(db: Client, found: Found): Promise<InstrumentSummary> {
    const alt = await db.from("instrument").select(SUMMARY).eq("symbol_alt", found.symbol).limit(1).maybeSingle();
    if (alt.error) throw alt.error;
    if (alt.data) return alt.data;
    const row = { symbol: found.symbol, exchange: found.exchange, kind: found.kind, name: found.name };
    const added = await db.from("instrument").insert(row).select(SUMMARY).single();
    if (!added.error) return added.data;
    if (added.error.code !== "23505") throw added.error;
    // Someone else added it first (unique symbol, exchange).
    const have = await db
        .from("instrument")
        .select(SUMMARY)
        .match({ symbol: found.symbol, exchange: found.exchange })
        .single();
    if (have.error) throw have.error;
    return have.data;
}
