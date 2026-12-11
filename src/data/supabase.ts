// The one supabase-js client, typed by database.types.ts and scoped to the trade_lens schema.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";

const url = import.meta.env.VITE_SUPABASE_URL;

const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export type Client = SupabaseClient<Database, "trade_lens">;

// The session lives in localStorage and refreshes itself. Every request carries the user's token, which is what
// auth.uid() in db/schema.sql's policies reads. The anon key is public by design; those policies protect the data.
// null when the project isn't configured (createClient throws on an empty URL).
export const supabase: Client | null =
    url && key ? createClient<Database, "trade_lens">(url, key, { db: { schema: "trade_lens" } }) : null;
