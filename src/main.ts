// Entry point: loads the styles in cascade order, then shows the sign-in screen or the signed-in workspace and swaps
// between them as the user signs in and out.

import "./styles/theme.css";
import "./styles/components.css";
import "./styles/sign-in.css";
import "./styles/workspace.css";
import "./styles/lists.css";
import "./styles/instrument.css";
import "./styles/chart.css";
import "./styles/layout.css";
import "./styles/dialog.css";
import { supabase } from "./data/supabase";
import { bootSplash, renderSignIn, topBar } from "./app/sign-in";
import { mountWatchlists } from "./app/watchlists";
import { el } from "./components/dom";
import { syncPreferences } from "./state/preferences";
import { writePlace } from "./state/url";
import { wordmark } from "./components/emblem";

const BOOT_STAGES = 5; // settings, markets, watchlists, prices, workspace (the fonts)

const FONT_WAIT_MS = 1500; // the most the splash waits for the web font

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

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
            // On sign-out the address drops the list and instrument; signed out at start-up, it keeps them, so a
            // bookmark opens there after signing in.
            if (!user && userId) writePlace({ list: null, item: null }, false);
            userId = user?.id ?? null;
            // supabase-js warns against awaiting its own calls inside this callback, so defer the rebuild.
            setTimeout(async () => {
                if (!user) {
                    void syncPreferences(null);
                    return renderSignIn(app, db);
                }
                // The splash covers the start-up: the account's preferences first, so Settings and the charts open
                // with them, then the workspace builds underneath it.
                const splash = bootSplash(BOOT_STAGES);
                app.replaceChildren(splash.element);
                splash.step("Loading your settings");
                await syncPreferences(db);
                if (userId !== user.id) return; // signed out (or in as someone else) meanwhile
                const body = el("div", { class: "workspace" });
                app.replaceChildren(topBar(db, user), el("main", { class: "app-main" }, body), splash.element);
                await mountWatchlists(body, db, splash.step);
                if (userId !== user.id) return;
                splash.step("Preparing your workspace");
                await Promise.race([document.fonts.ready, wait(FONT_WAIT_MS)]);
                splash.finish();
            });
        });
    }
}
