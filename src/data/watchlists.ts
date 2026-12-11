// Watchlist and catalogue queries: the signed-in user's watchlists and their items, and instrument search.

import type { Client } from "./supabase";

import type { Database } from "./database.types";

export const WATCHLIST_NAME_MAX = 80;
// the CHECK on watchlist.name in db/schema.sql
const SEARCH_LIMIT = 20;

const SUMMARY = "id, symbol, symbol_alt, name, kind, exchange";

export type Instrument = Database["trade_lens"]["Tables"]["instrument"]["Row"];

export type InstrumentSummary = Pick<Instrument, "id" | "symbol" | "symbol_alt" | "name" | "kind" | "exchange">;

export interface Watchlist {
    id: number;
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
        name: w.name,
        items: w.watchlist_item.map((item) => item.instrument).sort((a, b) => a.symbol.localeCompare(b.symbol)),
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
