// The signed-in user's annotations on an instrument (trade_lens.user_annotation): a note, and prices marked on its
// chart. Row-level security returns and accepts only the user's own rows, so there's no user filter here.

import type { Client } from "./supabase";

export const NOTE_MAX = 2000; // the CHECK on user_annotation.note in db/schema.sql

export const LEVELS_MAX = 10; // and on price_levels

export type Annotation = { note: string; levels: number[] };

export async function getAnnotation(db: Client, instrumentId: number): Promise<Annotation> {
    const { data, error } = await db
        .from("user_annotation")
        .select("note, price_levels")
        .eq("instrument_id", instrumentId)
        .maybeSingle();
    if (error) throw error;
    return { note: data?.note ?? "", levels: (data?.price_levels ?? []).map(Number) };
}

// An update, then an insert if there was no row: not an upsert, for the reason in user-preferences.ts (users may
// update only the note and prices).
export async function saveAnnotation(db: Client, instrumentId: number, a: Annotation): Promise<void> {
    const values = { note: a.note, price_levels: a.levels };
    const { data, error } = await db
        .from("user_annotation")
        .update(values)
        .eq("instrument_id", instrumentId)
        .select("instrument_id");
    if (error) throw error;
    if (data.length) return;
    const { error: insertError } = await db.from("user_annotation").insert({ instrument_id: instrumentId, ...values });
    if (insertError) throw insertError;
}
