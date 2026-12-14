// What the watchlist view's parts share: the Workspace, through which the rail (rail.ts), the screener's view
// (screener-view.ts) and a list's view (list-view.ts) read the view's state and ask index.ts to act on it.

import type { Client } from "../../data/supabase";
import type { InstrumentSummary, Watchlist } from "../../data/watchlists";

export type Workspace = {
    db: Client;
    view: HTMLElement; // the list's column
    status: HTMLElement; // its status line
    lists: () => Watchlist[]; // the user's own, the curated ones, then the screener
    selected: () => Watchlist | null;
    indices: () => InstrumentSummary[]; // for the benchmark
    select: (list: Watchlist) => void; // shows a list, as a pick in the rail does
    change: (action: () => Promise<void>, done?: () => void) => Promise<void>; // runs a change, re-reads the lists
    renderNav: () => void;
    renderView: () => void;
    renderTable: (wrap: HTMLElement, list: Watchlist) => void; // the list's quote rows into `wrap`
    closeInstrument: () => void;
    writeUrl: (push: boolean) => void;
    readUrl: () => void;
};
