// The signed-in user's preferences (trade_lens.user_preference): named values that follow them between devices.
// Row-level security returns and accepts only the user's own rows, so there's no user filter here.

import type { Client } from "./supabase";

// Every preference the user has saved, by name.
export async function loadPreferences(db: Client): Promise<Map<string, string>> {
    const { data, error } = await db.from("user_preference").select("preference, preference_value");
    if (error) throw error;
    return new Map(data.map((row) => [row.preference, row.preference_value]));
}

// An update, then an insert if there was no row. Not an upsert: PostgREST's sets every sent column on conflict,
// preference too, and users may update only preference_value (db/schema.sql), so it's refused even for new rows.
export async function savePreference(db: Client, preference: string, value: string): Promise<void> {
    const { data, error } = await db
        .from("user_preference")
        .update({ preference_value: value })
        .eq("preference", preference)
        .select("preference");
    if (error) throw error;
    if (data.length) return;
    const { error: insertError } = await db.from("user_preference").insert({ preference, preference_value: value });
    if (insertError) throw insertError;
}
