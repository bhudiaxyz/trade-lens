// Entry point: loads the styles in cascade order, then shows the sign-in screen or the signed-in workspace and swaps
// between them as the user signs in and out.

import "./styles/theme.css";
import "./styles/components.css";
import "./styles/sign-in.css";
import "./styles/workspace.css";
import "./styles/instrument.css";
import "./styles/layout.css";
import "./styles/dialog.css";
import { supabase } from "./data/supabase";
import { renderSignIn, topBar } from "./ui/sign-in";
import { mountWatchlists } from "./ui/watchlists";
import { el } from "./ui/dom";
import { wordmark } from "./ui/emblem";

const app = document.querySelector<HTMLDivElement>("#app");
if (app) {
    if (!supabase) {
        app.replaceChildren(
            el(
                "main",
                { class: "notice" },
                wordmark("h1"),
                el(
                    "p",
                    {},
                    "Supabase isn't configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local."
                )
            )
        );
    } else {
        const db = supabase;
        // Fires once at start-up with the stored session, then on every sign-in, sign-out and token refresh.
        // Lives as long as the page, so it's never unsubscribed.
        let userId: string | null | undefined; // undefined until the first event
        db.auth.onAuthStateChange((_event, session) => {
            const user = session?.user ?? null;
            // Token refreshes keep the same user; only rebuild when the user changes.
            if ((user?.id ?? null) === userId) return;
            userId = user?.id ?? null;
            // supabase-js warns against awaiting its own calls inside this callback, so defer the rebuild.
            setTimeout(() => {
                if (!user) return renderSignIn(app, db);
                const body = el("div", { class: "workspace" });
                app.replaceChildren(topBar(db, user), el("main", { class: "app-main" }, body));
                mountWatchlists(body, db);
            });
        });
    }
}
