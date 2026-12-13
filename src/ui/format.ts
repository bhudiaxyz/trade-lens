// Number and date formatting for prices and stats. Numbers use the browser's locale.

const FLAT_BELOW = 0.00005; // a move under 0.005% rounds to 0.00%, so it shows as flat

const SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", CAD: "C$", AUD: "A$", HKD: "HK$" };

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export type Direction = "up" | "down" | "flat";

const fixed = (v: number, digits = 2) =>
    v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

// The currency as a code: "" for indices, which are points, not money; GBp (Yahoo's pence) as GBX, as brokers
// write it.
export function currencyLabel(currency: string | null, kind: string): string {
    if (kind === "index" || !currency) return "";
    return currency === "GBp" ? "GBX" : currency;
}

// "AVGO:NASDAQ", or the symbol alone where no exchange is recorded (indices): as the panel shows it and the URL
// carries it.
export function venue(i: { symbol: string; exchange: string }): string {
    return i.exchange ? `${i.symbol}:${i.exchange}` : i.symbol;
}

export function price(value: number | null | undefined, currency: string | null, kind: string, digits = 2): string {
    if (value == null) return "—";
    const code = currencyLabel(currency, kind);
    return `${SYMBOLS[code] ?? code}${fixed(value, digits)}`;
}

export function change(value: number, digits = 2): string {
    return `${value > 0 ? "+" : value < 0 ? "−" : ""}${fixed(Math.abs(value), digits)}`;
}

// A beta or correlation: two places, a true minus and none on what rounds to zero.
export function ratio(value: number): string {
    return `${value < -0.005 ? "−" : ""}${fixed(Math.abs(value), 2)}`;
}

export function percent(fraction: number): string {
    return `${change(fraction * 100)}%`;
}

export function direction(previous: number | null, current: number | null): Direction {
    if (previous == null || current == null || previous === 0) return "flat";
    const pct = (current - previous) / previous;
    return Math.abs(pct) < FLAT_BELOW ? "flat" : pct > 0 ? "up" : "down";
}

// 3.03tn, 24.10bn, 315.65m, 42k.
export function compact(value: number | null | undefined): string {
    if (value == null) return "—";
    for (const [size, unit] of [
        [1e12, "tn"],
        [1e9, "bn"],
        [1e6, "m"],
        [1e3, "k"],
    ] as const) {
        if (Math.abs(value) >= size) return `${fixed(value / size).replace(/\.00$/, "")}${unit}`;
    }
    return fixed(value).replace(/\.00$/, "");
}

// Unix seconds (the market data's times) as a Date.
export const fromUnix = (unix: number): Date => new Date(unix * 1000);

export function date(unix: number | null | undefined, timeZone?: string): string {
    if (unix == null) return "—";
    return fromUnix(unix).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone,
    });
}

// "12 Dec 26", or "12 Dec 26 14:35" with the time, on the exchange's clock. Fixed English months, so the format
// is the same in every locale (en-GB's own short September is "Sept").
export function chartDate(timeZone: string | undefined, withTime: boolean): (unix: number) => string {
    const parts = new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "numeric",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone,
    });
    return (unix) => {
        const p: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
        for (const { type, value } of parts.formatToParts(fromUnix(unix))) p[type] = value;
        const day = `${p.day} ${MONTHS[Number(p.month) - 1]} ${p.year}`;
        return withTime ? `${day} ${p.hour}:${p.minute}` : day;
    };
}

// "10 Dec, 16:00 UTC-5": the exchange's own clock, as a broker shows it.
export function marketTime(unix: number, timeZone: string | null): string {
    return fromUnix(unix).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: timeZone ?? undefined,
        timeZoneName: "short",
    });
}
