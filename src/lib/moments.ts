// Date helpers for the moments calendar. Work on server and client.
// Days are plain "YYYY-MM-DD" strings and months "YYYY-MM": no time zones.

const intlLocale: Record<string, string> = { uz: "uz-Latn", ru: "ru", en: "en" };

export const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !DAY_RE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCDate() === d && y >= 1800;
}

/** Today in Tashkent, where most of the family lives. */
export function today(timeZone = "Asia/Tashkent") {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function daysInMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = Monday ... 6 = Sunday, as calendars in Uzbekistan start on Monday. */
export function weekdayMon(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

function fmt(day: string, locale: string, options: Intl.DateTimeFormatOptions) {
  const [y, m, d] = day.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(intlLocale[locale] ?? locale, { ...options, timeZone: "UTC" }).format(
      new Date(Date.UTC(y, (m || 1) - 1, d || 1)),
    );
  } catch {
    return day;
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "December 2026" */
export function monthTitle(month: string, locale: string) {
  return cap(fmt(`${month}-01`, locale, { month: "long", year: "numeric" }));
}

/** "Dec" */
export function monthShort(month: string, locale: string) {
  return cap(fmt(`${month}-01`, locale, { month: "short" }).replace(/\.$/, ""));
}

/** "Monday, 7 December 2026" */
export function dayTitle(day: string, locale: string) {
  return cap(fmt(day, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
}

/** "7 December 2026" */
export function dayShort(day: string, locale: string) {
  return fmt(day, locale, { day: "numeric", month: "long", year: "numeric" });
}

/** Monday-first short weekday names. */
export function weekdayNames(locale: string) {
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, i) => cap(fmt(`2024-01-0${i + 1}`, locale, { weekday: "short" })));
}

export const MAX_PHOTOS = 12;
