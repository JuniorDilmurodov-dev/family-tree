import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { FamilyGraph, type Rel } from "./graph";
import { PERSON_COLUMNS, type Person } from "./person";
import { PHOTO_BUCKET, thumbKey } from "./photo-keys";

export type Member = {
  user_id: string;
  role: "owner" | "admin" | "member";
  person_id: string | null;
  display_name: string | null;
};

/**
 * Everything a tree page needs, checked against the signed-in user:
 * strangers get a 404 because row-level security returns nothing.
 */
export async function loadFamilyTree(familyId: string, here: string) {
  const supabase = await createClient();

  // Everything at once: row-level security already hides other families, and
  // requireUser still redirects visitors who are not signed in.
  const [user, { data: family }, { data: persons }, { data: relRows }, { data: memberRows }, { data: media }] =
    await Promise.all([
      requireUser(here),
      supabase.from("families").select("id, name").eq("id", familyId).maybeSingle(),
      supabase.from("persons").select(PERSON_COLUMNS).eq("family_id", familyId).order("birth_date", { nullsFirst: false }),
      supabase.from("relationships").select("id, kind, person_a, person_b, end_date").eq("family_id", familyId),
      supabase
        .from("family_members")
        .select("user_id, role, person_id, profiles(display_name)")
        .eq("family_id", familyId)
        .order("joined_at"),
      supabase.from("media").select("id, storage_key").eq("family_id", familyId).eq("kind", "photo"),
    ]);
  if (!family) notFound();

  const people = (persons ?? []) as Person[];
  const rels: Rel[] = (relRows ?? []).map((r) => ({
    id: r.id,
    kind: r.kind as Rel["kind"],
    a: r.person_a,
    b: r.person_b,
    ended: Boolean(r.end_date),
  }));
  const members: Member[] = (memberRows ?? []).map((m) => ({
    user_id: m.user_id,
    role: m.role,
    person_id: m.person_id,
    display_name: (m.profiles as unknown as { display_name: string | null } | null)?.display_name ?? null,
  }));
  const me = members.find((m) => m.user_id === user.id);
  if (!me) notFound();
  const photoKeys = new Map((media ?? []).map((m) => [m.id as string, m.storage_key as string]));

  return {
    user,
    family: family as { id: string; name: string },
    people,
    byId: new Map(people.map((p) => [p.id, p])),
    rels,
    graph: new FamilyGraph(
      people.map((p) => p.id),
      rels,
    ),
    members,
    me,
    isAdmin: me.role === "owner" || me.role === "admin",
    photoKeys,
  };
}

export type FamilyTreeData = Awaited<ReturnType<typeof loadFamilyTree>>;

/** Short-lived links to photos in the private bucket, by person id. */
export async function photoUrls(
  data: Pick<FamilyTreeData, "people" | "photoKeys">,
  size: "thumb" | "full",
  only?: string[],
) {
  const wanted = data.people.filter(
    (p) => p.photo_media_id && data.photoKeys.has(p.photo_media_id) && (!only || only.includes(p.id)),
  );
  const paths = wanted.map((p) => {
    const key = data.photoKeys.get(p.photo_media_id!)!;
    return size === "thumb" ? thumbKey(key) : key;
  });
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const supabase = await createClient();
  const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 60 * 60 * 6);
  signed?.forEach((s, i) => {
    if (s.signedUrl) out.set(wanted[i].id, s.signedUrl);
  });
  return out;
}

/** Who the tree starts from: me, else the family's creator, else the first person. */
export function defaultRoot(data: Pick<FamilyTreeData, "me" | "members" | "people">) {
  if (data.me.person_id) return data.me.person_id;
  const owner = data.members.find((m) => m.role === "owner" && m.person_id);
  return owner?.person_id ?? data.people[0]?.id ?? null;
}
