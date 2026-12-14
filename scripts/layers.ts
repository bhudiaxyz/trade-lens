// Checks the browser code's layers (CONTRIBUTING.md "2. Architecture", AGENTS.md "Architecture"): every import
// follows the layers table (type-only imports of data/ are allowed anywhere), features don't import each other, there
// are no import cycles, and lib/ and analysis/ use no browser, storage, network or timer APIs. Run with
// `npm run layers` (Deno, read-only). Exits non-zero, listing each break, if any fails.

const SRC = new URL("../src/", import.meta.url);

// What each layer may import, besides itself.
const ALLOWED: Record<string, readonly string[]> = {
    lib: [],
    analysis: ["lib"],
    data: ["lib", "supabase"],
    config: ["lib", "analysis"],
    state: ["lib", "analysis", "config", "data"],
    components: ["lib"],
    charts: ["lib", "analysis", "config", "components"],
    features: ["lib", "analysis", "config", "components", "charts", "data", "state"],
    app: ["lib", "analysis", "config", "components", "charts", "data", "state", "features"],
};

const PURE = ["lib", "analysis"];

// APIs pure code mustn't touch: the page, storage, the network and timers.
const IMPURE =
    /\b(window|document|localStorage|sessionStorage|navigator|fetch|XMLHttpRequest|setTimeout|setInterval|requestAnimationFrame|addEventListener|dispatchEvent)\b/;

const IMPORT = /^(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+["'](\.{1,2}\/[^"']+)["']/gms;

// Every .ts file under src/ but the Edge Functions, as paths relative to src/ ("features/lists/rows.ts").
function files(dir = SRC, prefix = ""): string[] {
    return [...Deno.readDirSync(dir)].flatMap((e) => {
        const path = prefix + e.name;
        if (e.isDirectory) return path === "supabase" ? [] : files(new URL(e.name + "/", dir), path + "/");
        return e.name.endsWith(".ts") ? [path] : [];
    });
}

const isFile = (path: string) => {
    try {
        return Deno.statSync(new URL(path, SRC)).isFile;
    } catch {
        return false;
    }
};

// The file an import names, relative to src/, or null if it's outside src/ or missing.
function resolve(from: string, spec: string): string | null {
    const url = new URL(spec, new URL(from, SRC));
    if (!url.href.startsWith(SRC.href)) return null;
    const path = decodeURIComponent(url.href.slice(SRC.href.length));
    return [path, `${path}.ts`, `${path}/index.ts`].find(isFile) ?? null;
}

// "features", "app", "lib", …; a file directly under src/ (main.ts) is its own.
const layer = (path: string) => (path.includes("/") ? path.split("/")[0] : path);

// A feature's folder or file under features/ ("lists", "help.ts").
const feature = (path: string) => path.split("/")[1];

const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

const withoutStrings = (text: string) => text.replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');

// Every break in the source, and how many files were checked.
function check(): { count: number; breaks: string[] } {
    const all = files();
    const graph = new Map<string, string[]>();
    const breaks: string[] = [];

    for (const file of all) {
        const text = Deno.readTextFileSync(new URL(file, SRC));
        const targets: string[] = [];
        for (const [, whole, names, spec] of text.matchAll(IMPORT)) {
            const target = resolve(file, spec);
            if (!target) continue;
            targets.push(target);
            const [from, to] = [layer(file), layer(target)];
            if (from === to) {
                if (from === "features" && feature(file) !== feature(target) && feature(target) !== "shared")
                    breaks.push(`${file} imports ${target}: features don't import each other`);
                continue;
            }
            const typeOnly = Boolean(whole) || /^\{\s*(type\s+[^,}]+,?\s*)+\}$/.test(names.trim());
            if (to === "data" && typeOnly) continue;
            const allowed = ALLOWED[from];
            if (allowed && !allowed.includes(to))
                breaks.push(`${file} imports ${target}: ${from}/ may not import ${to}/`);
        }
        graph.set(file, targets);
        if (PURE.includes(layer(file))) {
            const code = withoutStrings(withoutComments(text));
            const hit = code.match(IMPURE);
            if (hit) breaks.push(`${file} uses ${hit[1]}: ${layer(file)}/ must stay pure`);
        }
    }

    // Cycles, by depth-first search, each reported from where it's first entered.
    const state = new Map<string, "open" | "done">();
    const visit = (file: string, path: string[]): void => {
        state.set(file, "open");
        for (const next of graph.get(file) ?? []) {
            if (state.get(next) === "open")
                breaks.push(`cycle: ${[...path.slice(path.indexOf(next)), next].join(" → ")}`);
            else if (!state.has(next)) visit(next, [...path, next]);
        }
        state.set(file, "done");
    };
    for (const file of all) if (!state.has(file)) visit(file, [file]);
    return { count: all.length, breaks };
}

const { count, breaks } = check();
if (breaks.length) {
    console.error(`layers: ${breaks.length} break${breaks.length > 1 ? "s" : ""}`);
    for (const b of breaks) console.error(`  ${b}`);
    Deno.exit(1);
}
console.log(`layers: ${count} files, no breaks`);
