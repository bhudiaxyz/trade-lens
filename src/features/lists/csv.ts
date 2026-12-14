// Export CSV: a list's rows and their measures as a spreadsheet download.

import { el } from "../../components/dom";
import { COLUMNS, type RowStat, value } from "./shared";

const CSV_FORMULA = /^[=+\-@\t\r]/; // spreadsheets run a cell starting with these as a formula

// The list as a CSV download: moves in percent, to two places. Text that a spreadsheet would run as a formula is
// prefixed with ' so it stays text.
export function downloadCsv(name: string, stats: RowStat[], benchmark: string | null): void {
    const text = (v: string) => `"${(CSV_FORMULA.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const pct = (v: number | null | undefined) => (v == null ? "" : (v * 100).toFixed(2));
    const head = ["Symbol", "Name", "Exchange", "Price", "Currency", ...COLUMNS.map(([, l]) => `${l} %`)];
    if (benchmark) head.push(`3M vs ${benchmark} %`);
    head.push("From 52W high %", "Rel. volume", "ATR %", "Latest signal");
    const lines = stats.map((s) =>
        [
            text(s.item.symbol),
            text(s.item.name),
            text(s.item.exchange),
            s.price == null ? "" : String(s.price),
            text(s.currency ?? ""),
            ...COLUMNS.map(([c]) => pct(value(s, c))),
            ...(benchmark ? [pct(s.rs)] : []),
            pct(s.fromHigh),
            s.relVol == null ? "" : s.relVol.toFixed(2),
            pct(s.atrPct),
            text(s.signal ?? ""),
        ].join(",")
    );
    const url = URL.createObjectURL(
        new Blob([[head.map(text).join(","), ...lines].join("\r\n")], { type: "text/csv" })
    );
    const a = el("a", { href: url, download: `${name.replace(/[\\/:*?"<>|]+/g, "-")}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url)); // after the download has started
}
