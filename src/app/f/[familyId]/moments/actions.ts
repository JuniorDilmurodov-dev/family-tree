"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PHOTO_BUCKET, thumbKey } from "@/lib/tree/photo-keys";
import { isDay, MAX_PHOTOS } from "@/lib/moments";

export type NewPhoto = { key: string; size: number; width: number; height: number };

export type MomentInput = {
  familyId: string;
  momentId?: string;
  day: string;
  title: string;
  note: string;
  personIds: string[];
  newPhotos: NewPhoto[];
  removedMediaIds: string[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function removeFiles(supabase: Supabase, keys: string[]) {
  if (keys.length) await supabase.storage.from(PHOTO_BUCKET).remove(keys.flatMap((k) => [k, thumbKey(k)]));
}

export async function saveMoment(input: MomentInput): Promise<{ error: string } | undefined> {
  const { familyId, momentId, day } = input;
  if (!isUuid(familyId) || (momentId !== undefined && !isUuid(momentId))) return { error: "failed" };
  if (!isDay(day) || day > "2100-01-01") return { error: "badDate" };
  if (!(await getCurrentUser())) return { error: "failed" };

  const note = String(input.note ?? "").trim().slice(0, 2000) || null;
  const title = String(input.title ?? "").trim().slice(0, 120) || null;
  const personIds = [...new Set((input.personIds ?? []).filter(isUuid))].slice(0, 200);
  const removed = (input.removedMediaIds ?? []).filter(isUuid);
  const photos = (input.newPhotos ?? [])
    .filter((p) => typeof p?.key === "string" && p.key.startsWith(`${familyId}/`) && !p.key.includes(".."))
    .slice(0, MAX_PHOTOS);

  const supabase = await createClient();

  // 1. The moment itself.
  let id = momentId;
  let firstPosition = 0;
  if (id) {
    const { data: updated, error } = await supabase
      .from("moments")
      .update({ happened_on: day, title, note })
      .eq("id", id)
      .eq("family_id", familyId)
      .select("id, moment_photos(position)");
    if (error || !updated?.length) return { error: "cannotEdit" };
    const positions = (updated[0].moment_photos as { position: number }[]).map((p) => p.position);
    firstPosition = positions.length ? Math.max(...positions) + 1 : 0;
  } else {
    if (!photos.length && !note && !title) return { error: "momentEmpty" };
    const { data: created, error } = await supabase
      .from("moments")
      .insert({ family_id: familyId, happened_on: day, title, note })
      .select("id")
      .single();
    if (error || !created) return { error: "failed" };
    id = created.id as string;
  }

  // 2. Photos taken off.
  if (removed.length) {
    const { data: keys } = await supabase.rpc("drop_moment_photos", { mid: id, media_ids: removed });
    await removeFiles(supabase, (keys as string[] | null) ?? []);
  }

  // 3. New photos (already uploaded by the browser).
  if (photos.length) {
    const { data: media, error } = await supabase
      .from("media")
      .insert(
        photos.map((p) => ({
          family_id: familyId,
          kind: "photo",
          storage_key: p.key,
          mime_type: p.key.endsWith(".webp") ? "image/webp" : "image/jpeg",
          size_bytes: Number(p.size) || null,
          width: Number(p.width) || null,
          height: Number(p.height) || null,
        })),
      )
      .select("id, storage_key");
    if (error || !media) {
      if (!momentId) await supabase.from("moments").delete().eq("id", id);
      return { error: "photoFailed" };
    }
    const order = new Map(photos.map((p, i) => [p.key, i]));
    const { error: linkError } = await supabase.from("moment_photos").insert(
      media.map((m) => ({
        moment_id: id,
        media_id: m.id,
        family_id: familyId,
        position: firstPosition + (order.get(m.storage_key) ?? 0),
      })),
    );
    if (linkError) return { error: "photoFailed" };
  }

  // 4. Who was there: replace the whole list.
  if (momentId) await supabase.from("moment_people").delete().eq("moment_id", id);
  if (personIds.length) {
    const { error } = await supabase
      .from("moment_people")
      .insert(personIds.map((pid) => ({ moment_id: id, person_id: pid, family_id: familyId })));
    if (error) return { error: "failed" };
  }

  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/moments/${day}`);
}

export async function deleteMoment(familyId: string, momentId: string): Promise<{ error: string } | undefined> {
  if (!isUuid(familyId) || !isUuid(momentId)) return { error: "failed" };
  const supabase = await createClient();
  const { data: day } = await supabase.from("moments").select("happened_on").eq("id", momentId).maybeSingle();
  const { data: keys, error } = await supabase.rpc("delete_moment", { mid: momentId });
  if (error) return { error: "cannotEdit" };
  await removeFiles(supabase, (keys as string[] | null) ?? []);
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(day ? `/f/${familyId}/moments/${day.happened_on}` : `/f/${familyId}/moments`);
}
