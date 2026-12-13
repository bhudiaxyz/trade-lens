// Types for the trade_lens schema (db/schema.sql), in the shape `supabase gen types typescript` produces.
// Written by hand; replace with the generated file once the project exists:
//   npx supabase gen types typescript --project-id <id> --schema trade_lens > src/data/database.types.ts
// Keep in step with db/schema.sql either way.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type InstrumentKind =
    | "stock"
    | "index"
    | "etf"
    | "fund"
    | "bond"
    | "currency"
    | "crypto"
    | "commodity"
    | "future"
    | "option"
    | "warrant"
    | "right"
    | "certificate"
    | "depositary_receipt"
    | "structured_product"
    | "spread_bet";

export type AssetClass =
    | "equity"
    | "fixed_income"
    | "foreign_exchange"
    | "digital_asset"
    | "commodity"
    | "derivative"
    | "index"
    | "multi_asset"
    | "volatility"
    | "other";

export type TradingStatus = "active" | "inactive" | "suspended" | "delisted" | "expired" | "prelaunch" | "unknown";

export type CatalogueCategory =
    | "indices"
    | "equities"
    | "etfs"
    | "fixed_income"
    | "commodities"
    | "crypto"
    | "foreign_exchange"
    | "derivatives"
    | "markets"
    | "other";

// The instrument columns beyond the identity ones, all optional on insert. NUMERIC columns arrive as numbers.
type InstrumentDetail = {
    exchange_mic: string | null;
    asset_class: AssetClass | null;
    subtype: string | null;
    description: string | null;
    issuer: string | null;
    website: string | null;
    isin: string | null;
    figi: string | null;
    composite_figi: string | null;
    cusip: string | null;
    sedol: string | null;
    lei: string | null;
    currency: string | null;
    country: string | null;
    trading_currency: string | null;
    base_currency: string | null;
    quote_currency: string | null;
    listing_country: string | null;
    timezone: string | null;
    sector: string | null;
    industry: string | null;
    trading_status: TradingStatus;
    is_active: boolean;
    is_tradable: boolean;
    underlying_instrument_id: number | null;
    expiry_date: string | null;
    maturity_date: string | null;
    first_notice_date: string | null;
    last_trade_date: string | null;
    strike_price: number | null;
    option_right: "call" | "put" | null;
    exercise_style: "american" | "european" | "bermudan" | "asian" | "other" | null;
    settlement_type: "cash" | "physical" | "crypto" | "net_cash" | "other" | null;
    contract_multiplier: number | null;
    contract_size: number | null;
    tick_size: number | null;
    lot_size: number | null;
    coupon_rate: number | null;
    details: Json;
};

export type Database = {
    trade_lens: {
        Tables: {
            instrument: {
                Row: InstrumentDetail & {
                    id: number;
                    symbol: string;
                    symbol_alt: string | null;
                    exchange: string;
                    kind: InstrumentKind;
                    name: string;
                    created_at: string;
                    updated_at: string;
                };
                Insert: Partial<InstrumentDetail> & {
                    symbol: string;
                    symbol_alt?: string | null;
                    exchange?: string;
                    kind: InstrumentKind;
                    name?: string;
                };
                Update: Record<string, never>; // signed-in users can't update the catalogue
                Relationships: [
                    {
                        foreignKeyName: "instrument_underlying_instrument_id_fkey";
                        columns: ["underlying_instrument_id"];
                        isOneToOne: false;
                        referencedRelation: "instrument";
                        referencedColumns: ["id"];
                    },
                ];
            };
            watchlist: {
                Row: { id: number; user_id: string; name: string; created_at: string };
                Insert: { name: string };
                Update: { name?: string };
                Relationships: [
                    {
                        foreignKeyName: "watchlist_user_id_fkey";
                        columns: ["user_id"];
                        isOneToOne: false;
                        referencedRelation: "user_profile";
                        referencedColumns: ["user_id"];
                    },
                ];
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
            user_profile: {
                Row: {
                    user_id: string;
                    first_name: string | null; // NULL until the user gives their name
                    last_name: string | null;
                    created_at: string;
                    updated_at: string;
                };
                Insert: { first_name?: string | null; last_name?: string | null }; // user_id defaults to auth.uid()
                Update: { first_name?: string | null; last_name?: string | null };
                Relationships: [];
            };
            user_preference: {
                Row: {
                    user_id: string;
                    preference: string;
                    preference_value: string;
                    created_at: string;
                    updated_at: string;
                };
                Insert: { preference: string; preference_value: string }; // user_id defaults to auth.uid()
                Update: { preference_value?: string };
                Relationships: [
                    {
                        foreignKeyName: "user_preference_user_id_fkey";
                        columns: ["user_id"];
                        isOneToOne: false;
                        referencedRelation: "user_profile";
                        referencedColumns: ["user_id"];
                    },
                ];
            };
            // A user's notes and chart price lines on an instrument; numeric[] comes back as numbers.
            user_annotation: {
                Row: {
                    user_id: string;
                    instrument_id: number;
                    note: string;
                    price_levels: number[];
                    created_at: string;
                    updated_at: string;
                };
                Insert: { instrument_id: number; note?: string; price_levels?: number[] }; // user_id defaults to auth.uid()
                Update: { note?: string; price_levels?: number[] };
                Relationships: [
                    {
                        foreignKeyName: "user_annotation_user_id_fkey";
                        columns: ["user_id"];
                        isOneToOne: false;
                        referencedRelation: "user_profile";
                        referencedColumns: ["user_id"];
                    },
                    {
                        foreignKeyName: "user_annotation_instrument_id_fkey";
                        columns: ["instrument_id"];
                        isOneToOne: false;
                        referencedRelation: "instrument";
                        referencedColumns: ["id"];
                    },
                ];
            };
            // Curated lists for everyone, maintained by the service role; signed-in users only read the active ones.
            catalogue_watchlist: {
                Row: {
                    id: number;
                    slug: string;
                    name: string;
                    category: CatalogueCategory;
                    description: string;
                    sort_order: number;
                    is_active: boolean;
                    created_at: string;
                    updated_at: string;
                };
                Insert: Record<string, never>;
                Update: Record<string, never>;
                Relationships: [];
            };
            catalogue_watchlist_item: {
                Row: { catalogue_watchlist_id: number; instrument_id: number; sort_order: number; added_at: string };
                Insert: Record<string, never>;
                Update: Record<string, never>;
                Relationships: [
                    {
                        foreignKeyName: "catalogue_watchlist_item_catalogue_watchlist_id_fkey";
                        columns: ["catalogue_watchlist_id"];
                        isOneToOne: false;
                        referencedRelation: "catalogue_watchlist";
                        referencedColumns: ["id"];
                    },
                    {
                        foreignKeyName: "catalogue_watchlist_item_instrument_id_fkey";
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
