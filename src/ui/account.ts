import type { User } from "@supabase/supabase-js";
import type { Client } from "../data/supabase";
import { el, errorText } from "./dom";

// Sign in by emailed magic link; the link returns to this page, where supabase-js picks the session out of the URL.
// The redirect must be listed under Authentication > URL Configuration in Supabase (BASE_URL is /trade-lens/).
export function renderAccount(root: HTMLElement, db: Client, user: User | null): void {
    const status = el("p", { role: "status", "aria-live": "polite" });

    if (user) {
        const signOut = el("button", { type: "button" }, "Sign out");
        signOut.addEventListener("click", async () => {
            const { error } = await db.auth.signOut();
            if (error) status.textContent = errorText(error);
        });
        root.replaceChildren(el("p", {}, "Signed in as ", el("strong", {}, user.email ?? "unknown")), signOut, status);
        return;
    }

    const email = el("input", {
        type: "email",
        id: "sign-in-email",
        name: "email",
        required: "",
        autocomplete: "email",
    });
    const submit = el("button", { type: "submit" }, "Email me a sign-in link");
    const form = el("form", {}, el("label", { for: "sign-in-email" }, "Email"), email, submit);
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        submit.disabled = true;
        status.textContent = "Sending…";
        const { error } = await db.auth.signInWithOtp({
            email: email.value.trim(),
            options: { emailRedirectTo: location.origin + import.meta.env.BASE_URL },
        });
        submit.disabled = false;
        status.textContent = error ? errorText(error) : "Check your email for the sign-in link.";
    });
    root.replaceChildren(el("h2", {}, "Sign in"), form, status);
}
