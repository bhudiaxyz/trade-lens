// Number and date formatting for prices and stats. Numbers use the browser's locale.

const FLAT_BELOW = 0.00005; // a move under 0.005% rounds to 0.00%, so it shows as flat

const SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", CAD: "C$", AUD: "A$", HKD: "HK$" };

// Time zones by name, in name order (exchanges' and the main markets'): standard time, then summer time (the same
// where there's none). Intl names only a few zones, and those differ by locale and browser, so the table fixes them.
// A zone with an older alias (Kiev, Calcutta…) has both; Settings lists the one the browser knows.
const ZONE_NAMES: Record<string, readonly [string, string]> = {
    "Africa/Cairo": ["EET", "EEST"],
    "Africa/Johannesburg": ["SAST", "SAST"],
    "Africa/Lagos": ["WAT", "WAT"],
    "Africa/Nairobi": ["EAT", "EAT"],
    "America/Anchorage": ["AKST", "AKDT"],
    "America/Argentina/Buenos_Aires": ["ART", "ART"],
    "America/Bogota": ["COT", "COT"],
    "America/Buenos_Aires": ["ART", "ART"],
    "America/Caracas": ["VET", "VET"],
    "America/Chicago": ["CST", "CDT"],
    "America/Denver": ["MST", "MDT"],
    "America/Edmonton": ["MST", "MDT"],
    "America/Halifax": ["AST", "ADT"],
    "America/Lima": ["PET", "PET"],
    "America/Los_Angeles": ["PST", "PDT"],
    "America/Mexico_City": ["CST", "CST"],
    "America/New_York": ["EST", "EDT"],
    "America/Phoenix": ["MST", "MST"],
    "America/Regina": ["CST", "CST"],
    "America/Santiago": ["CLT", "CLST"],
    "America/Sao_Paulo": ["BRT", "BRT"],
    "America/Toronto": ["EST", "EDT"],
    "America/Vancouver": ["PST", "PDT"],
    "America/Winnipeg": ["CST", "CDT"],
    "Asia/Bahrain": ["AST", "AST"],
    "Asia/Bangkok": ["ICT", "ICT"],
    "Asia/Calcutta": ["IST", "IST"],
    "Asia/Colombo": ["IST", "IST"],
    "Asia/Dhaka": ["BST", "BST"],
    "Asia/Dubai": ["GST", "GST"],
    "Asia/Ho_Chi_Minh": ["ICT", "ICT"],
    "Asia/Hong_Kong": ["HKT", "HKT"],
    "Asia/Jakarta": ["WIB", "WIB"],
    "Asia/Jerusalem": ["IST", "IDT"],
    "Asia/Karachi": ["PKT", "PKT"],
    "Asia/Kathmandu": ["NPT", "NPT"],
    "Asia/Katmandu": ["NPT", "NPT"],
    "Asia/Kolkata": ["IST", "IST"],
    "Asia/Kuala_Lumpur": ["MYT", "MYT"],
    "Asia/Kuwait": ["AST", "AST"],
    "Asia/Manila": ["PHT", "PHT"],
    "Asia/Qatar": ["AST", "AST"],
    "Asia/Rangoon": ["MMT", "MMT"],
    "Asia/Riyadh": ["AST", "AST"],
    "Asia/Saigon": ["ICT", "ICT"],
    "Asia/Seoul": ["KST", "KST"],
    "Asia/Shanghai": ["CST", "CST"],
    "Asia/Singapore": ["SGT", "SGT"],
    "Asia/Taipei": ["CST", "CST"],
    "Asia/Tehran": ["IRST", "IRST"],
    "Asia/Tokyo": ["JST", "JST"],
    "Asia/Yangon": ["MMT", "MMT"],
    "Atlantic/Reykjavik": ["GMT", "GMT"],
    "Australia/Adelaide": ["ACST", "ACDT"],
    "Australia/Brisbane": ["AEST", "AEST"],
    "Australia/Melbourne": ["AEST", "AEDT"],
    "Australia/Perth": ["AWST", "AWST"],
    "Australia/Sydney": ["AEST", "AEDT"],
    "Etc/UTC": ["UTC", "UTC"],
    "Europe/Amsterdam": ["CET", "CEST"],
    "Europe/Athens": ["EET", "EEST"],
    "Europe/Berlin": ["CET", "CEST"],
    "Europe/Brussels": ["CET", "CEST"],
    "Europe/Bucharest": ["EET", "EEST"],
    "Europe/Budapest": ["CET", "CEST"],
    "Europe/Copenhagen": ["CET", "CEST"],
    "Europe/Dublin": ["GMT", "IST"],
    "Europe/Helsinki": ["EET", "EEST"],
    "Europe/Istanbul": ["TRT", "TRT"],
    "Europe/Kiev": ["EET", "EEST"],
    "Europe/Kyiv": ["EET", "EEST"],
    "Europe/Lisbon": ["WET", "WEST"],
    "Europe/London": ["GMT", "BST"],
    "Europe/Luxembourg": ["CET", "CEST"],
    "Europe/Madrid": ["CET", "CEST"],
    "Europe/Moscow": ["MSK", "MSK"],
    "Europe/Oslo": ["CET", "CEST"],
    "Europe/Paris": ["CET", "CEST"],
    "Europe/Prague": ["CET", "CEST"],
    "Europe/Riga": ["EET", "EEST"],
    "Europe/Rome": ["CET", "CEST"],
    "Europe/Stockholm": ["CET", "CEST"],
    "Europe/Tallinn": ["EET", "EEST"],
    "Europe/Vienna": ["CET", "CEST"],
    "Europe/Vilnius": ["EET", "EEST"],
    "Europe/Warsaw": ["CET", "CEST"],
    "Europe/Zurich": ["CET", "CEST"],
    "Pacific/Auckland": ["NZST", "NZDT"],
    "Pacific/Fiji": ["FJT", "FJT"],
    "Pacific/Honolulu": ["HST", "HST"],
    UTC: ["UTC", "UTC"],
};

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// The date formats Settings > Locale offers; the first is the default.
export const DATE_FORMATS = [
    "DD MMM YYYY", // Default, if not specified
    "DD MMM YY",
    "YYYY-MM-DD",
    "DD/MM/YYYY",
    "MM/DD/YYYY",
    "MMM DD, YYYY",
] as const;

export type Direction = "up" | "down" | "flat";

export type DateFormat = (typeof DATE_FORMATS)[number];

let dateFormat: DateFormat = DATE_FORMATS[0]; // the user's, set by preferences.ts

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

export const toUnix = (ms: number): number => ms / 1000;

// Dates from here on use `format` (the user's, from preferences.ts).
export function setDateFormat(format: DateFormat): void {
    dateFormat = format;
}

// A date in the user's format (chartDate's), "—" for none.
export function date(unix: number | null | undefined, timeZone?: string): string {
    return unix == null ? "—" : chartDate(timeZone, false)(unix);
}

// A date in the user's format ("12 Dec 2026" by default) on the exchange's clock (a daily bar's day is the
// exchange's), or with the time ("12 Dec 2026 14:35"), all in UTC (the app's one clock, 24-hour). Fixed English
// months, so the format is the same in every locale (en-GB's own short September is "Sept").
export function chartDate(
    timeZone: string | undefined,
    withTime: boolean,
    format: DateFormat = dateFormat
): (unix: number) => string {
    const parts = new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: withTime ? "UTC" : timeZone,
    });
    return (unix) => {
        const p: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
        for (const { type, value } of parts.formatToParts(fromUnix(unix))) p[type] = value;
        const [d, m, y, mmm] = [p.day, p.month, p.year ?? "", MONTHS[Number(p.month) - 1]];
        const day = {
            "DD MMM YYYY": `${d} ${mmm} ${y}`,
            "DD MMM YY": `${d} ${mmm} ${y.slice(-2)}`,
            "YYYY-MM-DD": `${y}-${m}-${d}`,
            "DD/MM/YYYY": `${d}/${m}/${y}`,
            "MM/DD/YYYY": `${m}/${d}/${y}`,
            "MMM DD, YYYY": `${mmm} ${d}, ${y}`,
        }[format];
        return withTime ? `${day} ${p.hour}:${p.minute}` : day;
    };
}

// A day without its year, in the user's order, for a chart's axis: "12 Dec", "Dec 12", "12/12" or "12-12".
export function dayMonth(unix: number, timeZone: string | undefined): string {
    const full = chartDate(timeZone, false)(unix);
    if (dateFormat === "YYYY-MM-DD") return full.slice(5);
    return full.slice(0, dateFormat.includes("MMM") ? 6 : 5); // "12 Dec", "Dec 12", "12/12"
}

// A zone's offset from UTC at `when`, in minutes.
function offset(when: Date, timeZone: string): number {
    const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
        .formatToParts(when)
        .find((p) => p.type === "timeZoneName")?.value;
    const m = name?.match(/([+-])(\d\d):(\d\d)/);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

// A time zone's abbreviation at `unix` ("EST", "BST", "JST"), never an offset: summer time where the zone is ahead of
// its standard (the lesser of its January and July offsets). A zone outside the table is named by its city.
export function zoneName(unix: number, timeZone: string): string {
    const names = ZONE_NAMES[timeZone];
    if (!names) return timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone;
    if (names[0] === names[1]) return names[0];
    const when = fromUnix(unix);
    const year = when.getUTCFullYear();
    const standard = Math.min(
        offset(new Date(Date.UTC(year, 0, 1)), timeZone),
        offset(new Date(Date.UTC(year, 6, 1)), timeZone)
    );
    return names[offset(when, timeZone) > standard ? 1 : 0];
}

// Whether a zone has an abbreviation (is in ZONE_NAMES): the zones Settings offers.
export function namedZone(timeZone: string): boolean {
    return timeZone in ZONE_NAMES;
}

// A zone as a picker lists it: "America/New_York (EST/EDT)", "Asia/Tokyo (JST)", or the bare name outside the table.
export function zoneLabel(timeZone: string): string {
    const names = ZONE_NAMES[timeZone];
    if (!names) return timeZone;
    const abbr = names[0] === names[1] ? names[0] : names.join("/");
    return abbr === timeZone ? abbr : `${timeZone} (${abbr})`;
}

// "16:00 EST": the time on a zone's 24-hour clock, with its name.
function clock(unix: number, timeZone: string): string {
    const p: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
    const parts = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
    for (const { type, value } of parts.formatToParts(fromUnix(unix))) p[type] = value;
    return `${p.hour}:${p.minute} ${zoneName(unix, timeZone)}`;
}

// "10 Dec 26 16:00 EST (21:00 UTC)": a quote's time on the exchange's clock, as a broker shows it, then on the
// user's (`viewer`, Settings' time zone).
export function marketTime(unix: number, timeZone: string | null, viewer: string = "UTC"): string {
    const zone = timeZone ?? "UTC";
    return `${date(unix, zone)} ${clock(unix, zone)} (${clock(unix, viewer)})`;
}
