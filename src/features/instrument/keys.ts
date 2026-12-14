// The chart's keys, outside text fields and dialogs: 1 to 9 and 0 (the number row) pick a range (1D to MAX), and c
// switches candles. Listed in the Help dialog (features/help.ts).

import type { Range } from "../../data/market";
import { RANGE_LABELS } from "../../config/chart-options";
import { typing } from "../../components/dom";

// Listens until `signal` aborts.
export function chartKeys(signal: AbortSignal, on: { range: (range: Range) => void; candles: () => void }): void {
    addEventListener(
        "keydown",
        (event) => {
            if (
                typing(event) ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                document.querySelector("dialog[open]")
            )
                return;
            const pick = RANGE_LABELS[(Number(event.key) + 9) % 10]; // 1 is the first, 0 the tenth
            if (pick && /^[0-9]$/.test(event.key)) on.range(pick[0]);
            else if (event.key === "c") on.candles();
        },
        { signal }
    );
}
