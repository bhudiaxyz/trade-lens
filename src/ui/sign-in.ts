// Signing in and out: the signed-out screen (a candlestick backdrop with the title, and the email and password
// sign-in centred on it) and the signed-in top bar with Settings and Sign out.

import type { User } from "@supabase/supabase-js";
import type { Client } from "../data/supabase";
import { el, errorText, svg } from "./dom";
import { wordmark } from "./emblem";
import { settingsButton } from "./settings";

// The backdrop: a dim candlestick chart with a price line, drawn as SVG from a seeded random walk, so it's the same
// on every load and needs no image file.
const W = 1600;
const H = 900;
const CANDLES = 64;

// mulberry32: a small seeded generator, for a stable picture.
function rng(seed: number): () => number {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function splashChart(): SVGSVGElement {
    const root = svg("svg", {
        class: "splash-chart",
        viewBox: `0 0 ${W} ${H}`,
        preserveAspectRatio: "xMidYMid slice",
        "aria-hidden": "true",
    });

    const grid = svg("g", { class: "grid" });
    for (let y = 100; y < H; y += 100) grid.append(svg("line", { x1: 0, y1: y, x2: W, y2: y }));
    for (let x = 100; x < W; x += 200) grid.append(svg("line", { x1: x, y1: 0, x2: x, y2: H }));
    root.append(grid);

    // A rising walk with pullbacks, kept inside the middle band of the frame.
    const random = rng(1983);
    const step = W / CANDLES;
    let close = H * 0.68;
    const closes: number[] = [];
    const candles = svg("g", { class: "candles" });
    for (let i = 0; i < CANDLES; i++) {
        const open = close;
        close = Math.min(H * 0.82, Math.max(H * 0.2, open - 5 + (random() - 0.5) * 70));
        const high = Math.min(open, close) - random() * 30;
        const low = Math.max(open, close) + random() * 30;
        const x = i * step + step / 2;
        const up = close < open; // SVG y grows downward
        candles.append(
            svg(
                "g",
                { class: up ? "up" : "down" },
                svg("line", { x1: x, y1: high, x2: x, y2: low }),
                svg("rect", {
                    x: x - step * 0.3,
                    y: Math.min(open, close),
                    width: step * 0.6,
                    height: Math.max(2, Math.abs(close - open)),
                })
            )
        );
        closes.push(close);
    }
    root.append(candles);

    const points = closes.map((y, i) => `${(i * step + step / 2).toFixed(1)},${y.toFixed(1)}`).join(" ");
    root.append(svg("polyline", { class: "price", points, pathLength: 1 }));
    return root;
}

// The signed-out screen: the splash backdrop with the title, and the email and password sign-in centred on it.
// Accounts are created in Supabase (Authentication > Users); there's no sign-up here.
export function renderSignIn(root: HTMLElement, db: Client): void {
    const email = el("input", {
        type: "email",
        id: "sign-in-email",
        name: "email",
        required: "",
        autocomplete: "username",
    });
    const password = el("input", {
        type: "password",
        id: "sign-in-password",
        name: "password",
        required: "",
        autocomplete: "current-password",
    });
    const submit = el("button", { type: "submit", class: "primary" }, "Sign in");
    const status = el("p", { class: "status", role: "status", "aria-live": "polite" });

    const form = el(
        "form",
        { class: "sign-in", "aria-labelledby": "sign-in-title" },
        el("h2", { id: "sign-in-title" }, "Sign in"),
        el("label", { for: "sign-in-email" }, "Email"),
        email,
        el("label", { for: "sign-in-password" }, "Password"),
        password,
        submit,
        status
    );
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        submit.disabled = true;
        status.textContent = "Signing in…";
        const { error } = await db.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
        submit.disabled = false;
        if (!error) return; // onAuthStateChange swaps in the app
        status.textContent =
            error.code === "invalid_credentials" ? "Email or password is incorrect." : errorText(error);
        password.select();
    });

    root.replaceChildren(
        el(
            "main",
            { class: "splash" },
            splashChart(),
            el(
                "div",
                { class: "splash-content" },
                wordmark("h1"),
                el("p", { class: "tagline" }, "Explore the markets. Discover the signals. Trade with insight."),
                form
            )
        )
    );
    email.focus();
}

// The signed-in top bar.
export function topBar(db: Client, user: User): HTMLElement {
    const signOut = el("button", { type: "button", class: "quiet" }, "Sign out");
    signOut.addEventListener("click", () => void db.auth.signOut());
    return el("header", { class: "top-bar" }, wordmark("span"), settingsButton(db, user), signOut);
}
