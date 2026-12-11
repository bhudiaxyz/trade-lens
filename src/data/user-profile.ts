// The signed-in user's profile (trade_lens.user_profile): their name. The database makes the row when the account
// is created; row-level security returns and accepts only the user's own row, so there's no user filter here.

import type { Client } from "./supabase";

export const PROFILE_NAME_MAX = 100; // the CHECKs on user_profile.first_name and last_name in db/schema.sql

export interface UserProfile {
    firstName: string;
    lastName: string;
}

// null until the user has given their name.
export async function getUserProfile(db: Client): Promise<UserProfile | null> {
    const { data, error } = await db.from("user_profile").select("first_name, last_name").maybeSingle();
    if (error) throw error;
    return data?.first_name && data.last_name ? { firstName: data.first_name, lastName: data.last_name } : null;
}

// An upsert, so it works even for an account made before the database created profiles itself.
export async function saveUserProfile(db: Client, profile: UserProfile): Promise<void> {
    const { error } = await db
        .from("user_profile")
        .upsert(
            { first_name: profile.firstName.trim(), last_name: profile.lastName.trim() },
            { onConflict: "user_id" }
        );
    if (error) throw error;
}
