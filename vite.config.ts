// Vite build: served under /trade-lens/ (GitHub Pages), with three.js split into its own chunk.

import { defineConfig } from "vite";

export default defineConfig({
    base: "/trade-lens/",
    build: {
        target: "es2020",
        chunkSizeWarningLimit: 1000,
        rollupOptions: {
            output: {
                manualChunks: (id) => (id.includes("three") ? "three" : undefined),
            },
        },
    },
});
