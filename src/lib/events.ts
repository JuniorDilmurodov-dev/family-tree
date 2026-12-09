// Gatherings: small date helpers. Days are "YYYY-MM-DD" in Tashkent time.

const DAY = 24 * 60 * 60 * 1000;

/** Whole days from `today` to `day` (negative when it has passed). */
export function daysBetween(today: string, day: string) {
  const [y1, m1, d1] = today.split("-").map(Number);
  const [y2, m2, d2] = day.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY);
}

/** "18:00" from a database time "18:00:00". */
export function shortTime(time: string | null) {
  return time ? time.slice(0, 5) : null;
}

/** The same day `years` later (29 February becomes 28 February). */
export function addYears(day: string, years: number) {
  const [y, m, d] = day.split("-").map(Number);
  const ny = y + years;
  const last = new Date(Date.UTC(ny, m, 0)).getUTCDate();
  return `${ny}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
