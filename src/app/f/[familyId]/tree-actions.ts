"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PHOTO_BUCKET, thumbKey } from "@/lib/tree/photo-keys";

export type ActionResult = { error?: string } | undefined;
export type RelKind = "parent" | "child" | "spouse" | "sibling";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const RELS: RelKind[] = ["parent", "child", "spouse", "sibling"];

function text(fd: FormData, name: string, max = 80) {
  const v = String(fd.get(name) ?? "").trim().slice(0, max);
  return v || null;
}

/** Day / month / year boxes to a date and how precise it is. Year alone is fine. */
function partialDate(fd: FormData, prefix: string) {
  const y = Number(fd.get(`${prefix}_year`) || 0);
  const m = Number(fd.get(`${prefix}_month`) || 0);
  const d = Number(fd.get(`${prefix}_day`) || 0);
  if (!y && !m && !d) return { date: null, precision: "day" as const };
  const thisYear = new Date().getFullYear();
  if (!Number.isInteger(y) || y < 1000 || y > thisYear + 1) return { error: "badDate" };
  if (!m) return { date: `${y}-01-01`, precision: "year" as const };
  if (m < 1 || m > 12) return { error: "badDate" };
  const mm = String(m).padStart(2, "0");
  if (!d) return { date: `${y}-${mm}-01`, precision: "month" as const };
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return { error: "badDate" };
  return { date: `${y}-${mm}-${String(d).padStart(2, "0")}`, precision: "day" as const };
}

function readPerson(fd: FormData) {
  const first_name = text(fd, "first_name");
  if (!first_name) return { error: "nameRequired" };
  const birth = partialDate(fd, "birth");
  if ("error" in birth) return { error: birth.error };
  const is_deceased = fd.get("is_deceased") === "on";
  const death = is_deceased ? partialDate(fd, "death") : { date: null, precision: "day" as const };
  if ("error" in death) return { error: death.error };
  if (birth.date && death.date && death.date < birth.date) return { error: "deathBeforeBirth" };
  const gender = fd.get("gender");
  return {
    values: {
      first_name,
      last_name: text(fd, "last_name"),
      patronymic: text(fd, "patronymic"),
      nickname: text(fd, "nickname"),
      gender: gender === "male" || gender === "female" ? gender : null,
      birth_date: birth.date,
      birth_date_precision: birth.precision,
      birth_place: text(fd, "birth_place", 200),
      is_deceased,
      death_date: death.date,
      death_date_precision: death.precision,
      burial_place: is_deceased ? text(fd, "burial_place", 200) : null,
      occupation: text(fd, "occupation", 200),
      bio: text(fd, "bio", 10000),
    },
  };
}

async function parentsOf(supabase: Supabase, id: string) {
  const { data } = await supabase.from("relationships").select("person_a").eq("kind", "parent").eq("person_b", id);
  return (data ?? []).map((r) => r.person_a as string);
}

function dbError(error: { code?: string; message?: string } | null): string | null {
  if (!error) return null;
  if (error.code === "23505") return null; // already linked: nothing to do
  if (error.message?.includes("ancestor")) return "cycle";
  if (error.message?.includes("two parents")) return "tooManyParents";
  return "failed";
}

async function addParent(supabase: Supabase, familyId: string, parent: string, child: string) {
  const { error } = await supabase
    .from("relationships")
    .insert({ family_id: familyId, kind: "parent", person_a: parent, person_b: child });
  return dbError(error);
}

async function addSpouse(supabase: Supabase, familyId: string, a: string, b: string) {
  const { error } = await supabase
    .from("relationships")
    .insert({ family_id: familyId, kind: "spouse", person_a: a, person_b: b });
  return dbError(error);
}

/** Connect `other` to `anchor` as their parent / child / spouse / sibling. */
async function link(
  supabase: Supabase,
  familyId: string,
  rel: RelKind,
  anchor: string,
  other: string,
  opts: { otherParent?: string | null; marryWith?: string | null },
): Promise<string | null> {
  if (anchor === other) return "failed";
  switch (rel) {
    case "parent": {
      const existing = await parentsOf(supabase, anchor);
      if (existing.includes(other)) return null;
      if (existing.length >= 2) return "tooManyParents";
      const err = await addParent(supabase, familyId, other, anchor);
      if (err) return err;
      if (opts.marryWith && existing.includes(opts.marryWith)) {
        return addSpouse(supabase, familyId, opts.marryWith, other);
      }
      return null;
    }
    case "child": {
      const err = await addParent(supabase, familyId, anchor, other);
      if (err) return err;
      if (opts.otherParent && opts.otherParent !== other) {
        const ps = await parentsOf(supabase, other);
        if (ps.length < 2 && !ps.includes(opts.otherParent)) {
          return addParent(supabase, familyId, opts.otherParent, other);
        }
      }
      return null;
    }
    case "spouse":
      return addSpouse(supabase, familyId, anchor, other);
    case "sibling": {
      const ps = await parentsOf(supabase, anchor);
      if (!ps.length) return "needParent";
      const theirs = await parentsOf(supabase, other);
      for (const p of ps) {
        if (theirs.includes(p) || p === other) continue;
        const err = await addParent(supabase, familyId, p, other);
        if (err) return err;
      }
      return null;
    }
  }
}

/** Save a new photo (already uploaded by the browser) and drop the old one. */
async function setPhoto(supabase: Supabase, familyId: string, personId: string, fd: FormData, oldMediaId: string | null) {
  const key = String(fd.get("photo_key") ?? "");
  const remove = fd.get("remove_photo") === "1";
  if (!key && !remove) return null;

  let mediaId: string | null = null;
  if (key) {
    if (!key.startsWith(`${familyId}/`) || key.includes("..")) return "failed";
    const { data, error } = await supabase
      .from("media")
      .insert({
        family_id: familyId,
        kind: "photo",
        storage_key: key,
        mime_type: key.endsWith(".webp") ? "image/webp" : "image/jpeg",
        size_bytes: Number(fd.get("photo_size")) || null,
        width: Number(fd.get("photo_width")) || null,
        height: Number(fd.get("photo_height")) || null,
      })
      .select("id")
      .single();
    if (error || !data) return "failed";
    mediaId = data.id;
  }

  const { error } = await supabase.from("persons").update({ photo_media_id: mediaId }).eq("id", personId);
  if (error) return "failed";
  if (oldMediaId) await dropPhoto(supabase, oldMediaId);
  return null;
}

async function dropPhoto(supabase: Supabase, mediaId: string) {
  const { data: oldKey } = await supabase.rpc("drop_unused_photo", { mid: mediaId });
  if (typeof oldKey === "string") {
    await supabase.storage.from(PHOTO_BUCKET).remove([oldKey, thumbKey(oldKey)]);
  }
}

function personPath(familyId: string, personId: string) {
  return `/f/${familyId}/p/${personId}`;
}

/**
 * Create or edit a person. A new person can be linked to `anchor` as their
 * relative, or claimed as "me" (`claim=1`).
 */
export async function savePerson(fd: FormData): Promise<ActionResult> {
  const familyId = fd.get("family_id");
  const personId = fd.get("person_id");
  if (!isUuid(familyId)) return { error: "failed" };
  if (!(await getCurrentUser())) return { error: "failed" };

  const parsed = readPerson(fd);
  if ("error" in parsed) return { error: parsed.error };
  const supabase = await createClient();

  // Edit
  if (isUuid(personId)) {
    const { data: before } = await supabase
      .from("persons")
      .select("photo_media_id")
      .eq("id", personId)
      .eq("family_id", familyId)
      .maybeSingle();
    if (!before) return { error: "failed" };
    const { error } = await supabase.from("persons").update(parsed.values).eq("id", personId);
    if (error) return { error: error.message.includes("death_date") ? "deathBeforeBirth" : "failed" };
    const photoErr = await setPhoto(supabase, familyId, personId, fd, before.photo_media_id);
    if (photoErr) return { error: photoErr };
    revalidatePath(`/f/${familyId}`, "layout");
    redirect(personPath(familyId, personId));
  }

  // New person
  const rel = String(fd.get("rel") ?? "") as RelKind;
  const anchor = fd.get("anchor");
  const linking = isUuid(anchor) && RELS.includes(rel);
  if (linking && rel === "parent" && (await parentsOf(supabase, anchor)).length >= 2) {
    return { error: "tooManyParents" };
  }
  if (linking && rel === "sibling" && !(await parentsOf(supabase, anchor)).length) {
    return { error: "needParent" };
  }

  const { data: created, error } = await supabase
    .from("persons")
    .insert({ ...parsed.values, family_id: familyId })
    .select("id")
    .single();
  if (error || !created) return { error: "failed" };
  const newId = created.id as string;

  if (linking) {
    const otherParent = fd.get("other_parent");
    const marryWith = fd.get("marry_with");
    const err = await link(supabase, familyId, rel, anchor, newId, {
      otherParent: isUuid(otherParent) ? otherParent : null,
      marryWith: isUuid(marryWith) ? marryWith : null,
    });
    if (err) {
      await supabase.from("persons").delete().eq("id", newId);
      return { error: err };
    }
  }

  const photoErr = await setPhoto(supabase, familyId, newId, fd, null);
  if (photoErr) return { error: photoErr };

  if (fd.get("claim") === "1") {
    await supabase.rpc("claim_person", { fid: familyId, pid: newId });
  }

  revalidatePath(`/f/${familyId}`, "layout");
  redirect(linking ? personPath(familyId, anchor) : personPath(familyId, newId));
}

/** Link someone already in the tree as a relative of `anchor`. */
export async function linkExisting(fd: FormData): Promise<ActionResult> {
  const familyId = fd.get("family_id");
  const anchor = fd.get("anchor");
  const other = fd.get("other");
  const rel = String(fd.get("rel") ?? "") as RelKind;
  if (!isUuid(familyId) || !isUuid(anchor) || !isUuid(other) || !RELS.includes(rel)) return { error: "failed" };
  const supabase = await createClient();
  const otherParent = fd.get("other_parent");
  const marryWith = fd.get("marry_with");
  const err = await link(supabase, familyId, rel, anchor, other, {
    otherParent: isUuid(otherParent) ? otherParent : null,
    marryWith: isUuid(marryWith) ? marryWith : null,
  });
  if (err) return { error: err };
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(personPath(familyId, anchor));
}

export async function removeLink(familyId: string, relationshipId: string): Promise<ActionResult> {
  if (!isUuid(familyId) || !isUuid(relationshipId)) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.from("relationships").delete().eq("id", relationshipId).eq("family_id", familyId);
  if (error) return { error: "failed" };
  revalidatePath(`/f/${familyId}`, "layout");
  return undefined;
}

export async function deletePerson(familyId: string, personId: string): Promise<ActionResult> {
  if (!isUuid(familyId) || !isUuid(personId)) return { error: "failed" };
  const supabase = await createClient();
  const { data: before } = await supabase
    .from("persons")
    .select("photo_media_id")
    .eq("id", personId)
    .eq("family_id", familyId)
    .maybeSingle();
  // Their recorded answers go with them: note the files to remove.
  const { data: voices } = await supabase
    .from("answers")
    .select("media(storage_key), questions!inner(person_id)")
    .eq("questions.person_id", personId)
    .not("voice_media_id", "is", null);
  const { data: deleted, error } = await supabase.from("persons").delete().eq("id", personId).select("id");
  if (error || !deleted?.length) return { error: "cannotDelete" };
  if (before?.photo_media_id) await dropPhoto(supabase, before.photo_media_id);
  const voiceKeys = (voices ?? [])
    .map((v) => (v.media as unknown as { storage_key: string } | null)?.storage_key)
    .filter((k): k is string => Boolean(k));
  if (voiceKeys.length) await supabase.storage.from(PHOTO_BUCKET).remove(voiceKeys);
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/tree`);
}

/** "This is me" (or, with null, "this is not me"). */
export async function claimPerson(familyId: string, personId: string | null): Promise<ActionResult> {
  if (!isUuid(familyId) || (personId !== null && !isUuid(personId))) return { error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("claim_person", { fid: familyId, pid: personId });
  if (error) return { error: error.code === "23505" ? "alreadyClaimed" : "failed" };
  revalidatePath(`/f/${familyId}`, "layout");
  if (personId) redirect(`/f/${familyId}/tree?focus=${personId}`);
  return undefined;
}
