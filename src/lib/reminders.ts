// Birthdays and remembrance days: which ones are coming up.
// All dates are counted in Tashkent time, like the push reminders.

import type { Person } from "./tree/person";

export const FAMILY_TIME_ZONE = "Asia/Tashkent";

/** Today's date in Tashkent as YYYY-MM-DD. */
export function todayInTashkent(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FAMILY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The date in year `y` of a yearly day; 29 February falls on 28 February in other years. */
function inYear(m: number, d: number, y: number) {
  if (m === 2 && d === 29 && !isLeap(y)) d = 28;
  return Date.UTC(y, m - 1, d);
}

const DAY = 24 * 60 * 60 * 1000;

/** Days from `today` until the next time this yearly date comes (0 = today), and that year. */
export function nextOccurrence(date: string, today: string) {
  const [, m, d] = date.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  const t = Date.UTC(ty, tm - 1, td);
  let y = ty;
  let at = inYear(m, d, y);
  if (at < t) at = inYear(m, d, ++y);
  return { days: Math.round((at - t) / DAY), year: y, date: new Date(at).toISOString().slice(0, 10) };
}

export type Upcoming = {
  kind: "birthday" | "memorial";
  person: Pick<Person, "id" | "first_name" | "last_name">;
  days: number;
  /** Turning this age, or this many years since they passed away. Null when the year is unknown. */
  years: number | null;
  /** The day it falls on, YYYY-MM-DD. */
  date: string;
};

type DatedPerson = Pick<
  Person,
  | "id"
  | "first_name"
  | "last_name"
  | "is_deceased"
  | "birth_date"
  | "birth_date_precision"
  | "death_date"
  | "death_date_precision"
>;

/**
 * Birthdays of living relatives and remembrance days of those who passed away,
 * within the next `within` days, soonest first. Only dates known to the day count.
 */
export function upcomingDays(people: DatedPerson[], within = 30, today = todayInTashkent()): Upcoming[] {
  const out: Upcoming[] = [];
  for (const p of people) {
    const kind = p.is_deceased ? "memorial" : "birthday";
    const date = p.is_deceased ? p.death_date : p.birth_date;
    const precision = p.is_deceased ? p.death_date_precision : p.birth_date_precision;
    if (!date || precision !== "day") continue;
    const next = nextOccurrence(date, today);
    if (next.days > within) continue;
    const years = next.year - Number(date.slice(0, 4));
    if (kind === "memorial" && years < 1) continue;
    out.push({
      kind,
      person: { id: p.id, first_name: p.first_name, last_name: p.last_name },
      days: next.days,
      years: years > 0 ? years : null,
      date: next.date,
    });
  }
  return out.sort((a, b) => a.days - b.days || a.person.first_name.localeCompare(b.person.first_name));
}
