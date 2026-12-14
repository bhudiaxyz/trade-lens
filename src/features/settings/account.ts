// Settings > Account: the user's name, saved to their profile (data/user-profile.ts) and shown at the top of the menu.

import type { User } from "@supabase/supabase-js";
import type { Client } from "../../data/supabase";
import { getUserProfile, PROFILE_NAME_MAX, saveUserProfile, type UserProfile } from "../../data/user-profile";
import { menuItem, page } from "../../components/dialog";
import { el, errorText } from "../../components/dom";
import type { Nav, Section } from "./shared";

// `who` is the menu's name line and `loadStatus` its status line, for a profile that can't be read.
export function accountSection(
    db: Client,
    user: User,
    nav: Nav,
    menu: { who: HTMLElement; loadStatus: HTMLElement }
): Section {
    let profile: UserProfile | null = null;
    const item = menuItem("Account");
    const nameInput = (id: string, autocomplete: string) =>
        el("input", { id, required: "", maxlength: String(PROFILE_NAME_MAX), autocomplete });
    const first = nameInput("account-first", "given-name");
    const last = nameInput("account-last", "family-name");
    const saveStatus = el("p", { class: "hint", role: "status", "aria-live": "polite" });
    const nameForm = el(
        "form",
        { class: "name-form" },
        el("div", { class: "field" }, el("label", { for: "account-first" }, "First name"), first),
        el("div", { class: "field" }, el("label", { for: "account-last" }, "Last name"), last),
        el("div", { class: "dialog-actions" }, el("button", { type: "submit", class: "small" }, "Save name")),
        saveStatus
    );
    nameForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const next = { firstName: first.value.trim(), lastName: last.value.trim() };
        if (!next.firstName || !next.lastName) {
            saveStatus.textContent = "Enter both names.";
            return;
        }
        try {
            await saveUserProfile(db, next);
            profile = next;
            saveStatus.textContent = "Saved.";
        } catch (error) {
            saveStatus.textContent = `Not saved: ${errorText(error)}`;
        }
        summarise();
    });
    const accountPage = page(
        "settings-account",
        "Account",
        nav.toMenu(item.button),
        nav.close,
        el("p", { class: "message" }, user.email ? `Signed in as ${user.email}` : "Signed in"),
        nameForm
    );

    function summarise(): void {
        const name = profile ? `${profile.firstName} ${profile.lastName}` : "";
        menu.who.textContent = name;
        menu.who.hidden = !profile;
        item.value.textContent = name || "Add your name";
    }

    // Read each time Settings opens, so it's never stale.
    async function refresh(): Promise<void> {
        try {
            profile = await getUserProfile(db);
            menu.loadStatus.textContent = "";
        } catch (error) {
            menu.loadStatus.textContent = `Your name couldn't be loaded: ${errorText(error)}`;
        }
        first.value = profile?.firstName ?? "";
        last.value = profile?.lastName ?? "";
        saveStatus.textContent = "";
        summarise();
    }

    return { item, pages: [accountPage], summarise, refresh };
}
