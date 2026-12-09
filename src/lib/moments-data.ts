import "server-only";
import { createClient } from "@/lib/supabase/server";
import { PHOTO_BUCKET, thumbKey } from "@/lib/tree/photo-keys";
import { displayName, initials, type Person } from "@/lib/tree/person";
import type { TagPerson } from "@/app/f/[familyId]/moments/moment-editor";

/** Short-lived links for storage keys, in one request. Missing ones are left out. */
export async function signKeys(keys: string[]) {
  const out = new Map<string, string>();
  const unique = [...new Set(keys)];
  if (!unique.length) return out;
  const supabase = await createClient();
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(unique, 60 * 60 * 6);
  data?.forEach((s, i) => {
    if (s.signedUrl) out.set(unique[i], s.signedUrl);
  });
  return out;
}

export { thumbKey };

/**
 * People to tag, me first. First names are enough in one family; when two
 * people share a first name, show the full name.
 */
export function tagPeople(people: Person[], meId: string | null, thumbs: Map<string, string>): TagPerson[] {
  const firstCount = new Map<string, number>();
  for (const p of people) firstCount.set(p.first_name, (firstCount.get(p.first_name) ?? 0) + 1);
  return [...people]
    .sort((a, b) => {
      if (a.id === meId) return -1;
      if (b.id === meId) return 1;
      return displayName(a).localeCompare(displayName(b));
    })
    .map((p) => ({
      id: p.id,
      name: (firstCount.get(p.first_name) ?? 0) > 1 ? displayName(p) : p.nickname ? `${p.first_name} (${p.nickname})` : p.first_name,
      initials: initials(p),
      thumb: thumbs.get(p.id) ?? null,
      isMe: p.id === meId,
    }));
}
