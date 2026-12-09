// The family timeline: births, weddings, moves, graduations, deaths, moments
// and gatherings across generations, in one list. Works on server and client.

import type { Person, Precision } from "./tree/person";

export const LIFE_KINDS = ["wedding", "move", "study", "graduation", "work", "army", "other"] as const;
export type LifeKind = (typeof LIFE_KINDS)[number];

export const LIFE_ICON: Record<LifeKind, string> = {
  wedding: "💍",
  move: "🏠",
  study: "📚",
  graduation: "🎓",
  work: "💼",
  army: "🎖️",
  other: "⭐",
};

export type LifeEventRow = {
  id: string;
  kind: LifeKind;
  happened_on: string;
  precision: Precision;
  title: string | null;
  created_by: string | null;
  life_event_people: { person_id: string }[];
};

export type MomentRow = {
  id: string;
  happened_on: string;
  title: string | null;
  note: string | null;
  moment_people: { person_id: string }[];
  moment_photos: { media: { storage_key: string } | null }[];
};

export type EventRow = { id: string; title: string; starts_on: string };

export type TimelineItem =
  | { type: "birth"; date: string; precision: Precision; person: Person }
  | { type: "death"; date: string; precision: Precision; person: Person }
  | { type: "life"; date: string; precision: Precision; event: LifeEventRow; people: Person[] }
  | { type: "moment"; date: string; precision: "day"; moment: MomentRow; people: Person[]; photoKey: string | null }
  | { type: "gathering"; date: string; precision: "day"; event: EventRow };

/**
 * Everything that happened, oldest first. A gathering is left out when the
 * family already added a moment for that day (the moment has the photos).
 */
export function buildTimeline(
  people: Person[],
  lifeEvents: LifeEventRow[],
  moments: MomentRow[],
  events: EventRow[],
  today: string,
): TimelineItem[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const pick = (ids: { person_id: string }[]) => ids.flatMap((x) => byId.get(x.person_id) ?? []);
  const items: TimelineItem[] = [];
  for (const p of people) {
    if (p.birth_date) items.push({ type: "birth", date: p.birth_date, precision: p.birth_date_precision, person: p });
    if (p.is_deceased && p.death_date) items.push({ type: "death", date: p.death_date, precision: p.death_date_precision, person: p });
  }
  for (const e of lifeEvents) {
    items.push({ type: "life", date: e.happened_on, precision: e.precision, event: e, people: pick(e.life_event_people) });
  }
  const momentDays = new Set<string>();
  for (const m of moments) {
    momentDays.add(m.happened_on);
    items.push({
      type: "moment",
      date: m.happened_on,
      precision: "day",
      moment: m,
      people: pick(m.moment_people),
      photoKey: m.moment_photos[0]?.media?.storage_key ?? null,
    });
  }
  for (const e of events) {
    if (e.starts_on <= today && !momentDays.has(e.starts_on)) {
      items.push({ type: "gathering", date: e.starts_on, precision: "day", event: e });
    }
  }
  // Births before other things on the same day; unknown day/month first in their year.
  const rank = { birth: 0, life: 1, gathering: 2, moment: 3, death: 4 } as const;
  return items.sort(
    (a, b) => a.date.localeCompare(b.date) || rank[a.type] - rank[b.type],
  );
}

/** Items grouped by year, keeping order. */
export function byYear(items: TimelineItem[]) {
  const out: { year: string; items: TimelineItem[] }[] = [];
  for (const it of items) {
    const y = it.date.slice(0, 4);
    if (out.at(-1)?.year !== y) out.push({ year: y, items: [] });
    out.at(-1)!.items.push(it);
  }
  return out;
}

/** "Ali, Zuhra and Karim" */
export function nameList(names: string[], locale: string) {
  try {
    return new Intl.ListFormat(locale === "uz" ? "uz-Latn" : locale, { type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
