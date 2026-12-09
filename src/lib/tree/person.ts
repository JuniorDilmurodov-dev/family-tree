// Person fields as stored in the database, plus small display helpers that
// work on both server and client.

import type { Gender } from "./graph";

export type Precision = "day" | "month" | "year";

export type Person = {
  id: string;
  family_id: string;
  first_name: string;
  last_name: string | null;
  patronymic: string | null;
  nickname: string | null;
  gender: Gender;
  birth_date: string | null;
  birth_date_precision: Precision;
  birth_place: string | null;
  is_deceased: boolean;
  death_date: string | null;
  death_date_precision: Precision;
  burial_place: string | null;
  occupation: string | null;
  bio: string | null;
  photo_media_id: string | null;
  created_by: string | null;
};

export const PERSON_COLUMNS =
  "id, family_id, first_name, last_name, patronymic, nickname, gender, birth_date, birth_date_precision, birth_place, is_deceased, death_date, death_date_precision, burial_place, occupation, bio, photo_media_id, created_by";

export function displayName(p: Pick<Person, "first_name" | "last_name">) {
  return [p.first_name, p.last_name].filter(Boolean).join(" ");
}

export function initials(p: Pick<Person, "first_name" | "last_name">) {
  return (p.first_name.charAt(0) + (p.last_name?.charAt(0) ?? "")).toUpperCase();
}

export function year(date: string | null) {
  return date ? Number(date.slice(0, 4)) : null;
}

/** "1950", "1950 – 2010", "? – 2010" */
export function lifeYears(p: Pick<Person, "birth_date" | "death_date" | "is_deceased">) {
  const b = year(p.birth_date);
  const d = year(p.death_date);
  if (p.is_deceased) {
    if (!b && !d) return "";
    return `${b ?? "?"} – ${d ?? "?"}`;
  }
  return b ? String(b) : "";
}

const intlLocale: Record<string, string> = { uz: "uz-Latn", ru: "ru", en: "en" };

/** A date shown only as precisely as it is known: "12 March 1950", "March 1950" or "1950". */
export function formatDate(date: string | null, precision: Precision, locale: string) {
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number);
  if (precision === "year") return String(y);
  const value = new Date(Date.UTC(y, m - 1, d));
  const options: Intl.DateTimeFormatOptions =
    precision === "month"
      ? { year: "numeric", month: "long", timeZone: "UTC" }
      : { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" };
  try {
    return new Intl.DateTimeFormat(intlLocale[locale] ?? locale, options).format(value);
  } catch {
    return date;
  }
}

/** Age in whole years today (or at death). */
export function age(p: Pick<Person, "birth_date" | "death_date" | "is_deceased">, today = new Date()) {
  if (!p.birth_date) return null;
  const [by, bm, bd] = p.birth_date.split("-").map(Number);
  let end = today;
  if (p.is_deceased) {
    if (!p.death_date) return null;
    const [dy, dm, dd] = p.death_date.split("-").map(Number);
    end = new Date(Date.UTC(dy, dm - 1, dd));
  }
  let a = end.getUTCFullYear() - by;
  if (end.getUTCMonth() + 1 < bm || (end.getUTCMonth() + 1 === bm && end.getUTCDate() < bd)) a--;
  return a >= 0 ? a : null;
}

/** Brothers and sisters sorted oldest first; unknown birth dates go last. */
export function birthOrderKey(p: Pick<Person, "birth_date">) {
  return p.birth_date ?? "9999";
}
