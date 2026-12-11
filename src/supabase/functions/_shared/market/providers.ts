// The market-data providers the `market` function can use. To add one, implement MarketProvider (types.ts) in its
// own file and list it here. MARKET_PROVIDER (a function secret) picks the default; a request may name another.

import type { MarketProvider } from "./types.ts";
import { yahoo } from "./yahoo.ts";

const PROVIDERS: Record<string, MarketProvider> = { [yahoo.id]: yahoo };

export function provider(id: string | undefined): MarketProvider | null {
    const wanted = id ?? Deno.env.get("MARKET_PROVIDER") ?? yahoo.id;
    return PROVIDERS[wanted] ?? null;
}
