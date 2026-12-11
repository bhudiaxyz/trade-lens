// Types for the trade_lens schema (db/schema.sql), in the shape `supabase gen types typescript` produces.
// Written by hand; replace with the generated file once the project exists:
//   npx supabase gen types typescript --project-id <id> --schema trade_lens > src/data/database.types.ts
// Keep in step with db/schema.sql either way.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type InstrumentKind =
    "stock" | "index" | "etf" | "fund" | "bond" | "currency" | "crypto" | "commodity" | "future" | "option";

export type Database = {
    trade_lens: {
        Tables: {
            instrument: {
                Row: {
                    id: number;
                    symbol: string;
                    symbol_alt: string | null;
                    exchange: string;
                    kind: InstrumentKind;
                    name: string;
                    isin: string | null;
                    currency: string | null;
                    country: string | null;
                    sector: string | null;
                    industry: string | null;
                    details: Json;
                    created_at: string;
                };
                Insert: {
                    symbol: string;
                    symbol_alt?: string | null;
                    exchange?: string;
                    kind: InstrumentKind;
                    name?: string;
                    isin?: string | null;
                    currency?: string | null;
                    country?: string | null;
                    sector?: string | null;
                    industry?: string | null;
                    details?: Json;
                };
                Update: Record<string, never>; // signed-in users can't update the catalogue
                Relationships: [];
            };
            watchlist: {
                Row: { id: number; owner: string; name: string; created_at: string };
                Insert: { name: string };
                Update: { name?: string };
                Relationships: [];
            };
            watchlist_item: {
                Row: { watchlist_id: number; instrument_id: number; added_at: string };
                Insert: { watchlist_id: number; instrument_id: number };
                Update: Record<string, never>;
                Relationships: [
                    {
                        foreignKeyName: "watchlist_item_watchlist_id_fkey";
                        columns: ["watchlist_id"];
                        isOneToOne: false;
                        referencedRelation: "watchlist";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "watchlist_item_instrument_id_fkey";
                        columns: ["instrument_id"];
                        isOneToOne: false;
                        referencedRelation: "instrument";
                        referencedColumns: ["id"];
                    },
                ];
            };
        };
        Views: { [_ in never]: never };
        Functions: { [_ in never]: never };
        Enums: { [_ in never]: never };
        CompositeTypes: { [_ in never]: never };
    };
};
