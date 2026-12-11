import { supabase } from "./data/supabase";
import { renderAccount } from "./ui/account";
import { renderWatchlists } from "./ui/watchlists";
import { el } from "./ui/dom";

const app = document.querySelector<HTMLDivElement>("#app");
if (app) {
    const account = el("section", { "aria-label": "Account" });
    const watchlists = el("section", { "aria-label": "Watchlists" });
    app.replaceChildren(el("h1", {}, "Trade Lens"), account, watchlists);

    if (!supabase) {
        account.textContent =
            "Supabase isn't configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.";
    } else {
        const db = supabase;
        // Fires once at start-up with the stored session, then on every sign-in, sign-out and token refresh.
        // Lives as long as the page, so it's never unsubscribed.
        let userId: string | undefined;
        db.auth.onAuthStateChange((_event, session) => {
            const user = session?.user ?? null;
            renderAccount(account, db, user);
            // Token refreshes keep the same user; only re-load watchlists when the user changes.
            if (user?.id === userId) return;
            userId = user?.id;
            // supabase-js warns against awaiting its own calls inside this callback, so defer the load.
            if (user) setTimeout(() => void renderWatchlists(watchlists, db));
            else watchlists.replaceChildren();
        });
    }
}
