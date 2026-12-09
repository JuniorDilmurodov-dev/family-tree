"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { MAX_VOICE_MS } from "@/lib/ask";
import { isDay, today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { PHOTO_BUCKET } from "@/lib/tree/photo-keys";
import { isUuid } from "@/lib/uuid";

export type CapsuleInput = {
  familyId: string;
  /** Made in the browser, so files can be uploaded into the capsule's folder first. */
  capsuleId: string;
  opensOn: string;
  forEveryone: boolean;
  personIds: string[];
  body: string;
  photoKey: string | null;
  voice: { key: string; durationMs: number } | null;
};

/** Seal a time capsule. Its files are already uploaded by the browser. */
export async function sealCapsule(input: CapsuleInput): Promise<{ error: string } | undefined> {
  const { familyId, capsuleId } = input;
  if (!isUuid(familyId) || !isUuid(capsuleId)) return { error: "failed" };
  if (!(await getCurrentUser())) return { error: "failed" };

  const folder = `${familyId}/capsule/${capsuleId}/`;
  const ok = (k: unknown): k is string => typeof k === "string" && k.startsWith(folder) && !k.includes("..");
  const photoKey = ok(input.photoKey) ? input.photoKey : null;
  const voice = input.voice && ok(input.voice.key) ? input.voice : null;
  const body = String(input.body ?? "").trim().slice(0, 5000) || null;
  const personIds = [...new Set((input.personIds ?? []).filter(isUuid))].slice(0, 100);
  const forEveryone = Boolean(input.forEveryone);

  const supabase = await createClient();
  const files = [photoKey, voice?.key].filter((k): k is string => Boolean(k));
  const fail = async (error: string) => {
    if (files.length) await supabase.storage.from(PHOTO_BUCKET).remove(files);
    return { error };
  };

  if (!body && !photoKey && !voice) return fail("capsuleEmpty");
  if (!forEveryone && !personIds.length) return fail("capsuleWho");
  if (!isDay(input.opensOn) || input.opensOn <= todayIn() || input.opensOn >= "2200-01-01") return fail("capsuleDate");

  const { error } = await supabase.from("time_capsules").insert({
    id: capsuleId,
    family_id: familyId,
    opens_on: input.opensOn,
    for_everyone: forEveryone,
    body,
    photo_key: photoKey,
    voice_key: voice?.key ?? null,
    voice_ms: voice ? Math.min(Math.max(0, Math.round(Number(voice.durationMs) || 0)), MAX_VOICE_MS + 30_000) : null,
  });
  if (error) return fail("failed");
  if (!forEveryone) {
    const { error: whoError } = await supabase
      .from("capsule_recipients")
      .insert(personIds.map((pid) => ({ capsule_id: capsuleId, person_id: pid, family_id: familyId })));
    if (whoError) {
      await supabase.from("time_capsules").delete().eq("id", capsuleId);
      return fail("failed");
    }
  }
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/capsules?sealed=${capsuleId}`);
}

export async function deleteCapsule(familyId: string, capsuleId: string) {
  if (!isUuid(familyId) || !isUuid(capsuleId)) return;
  const supabase = await createClient();
  const { data: keys } = await supabase.rpc("delete_capsule", { cid: capsuleId });
  const list = (keys as string[] | null) ?? [];
  if (list.length) await supabase.storage.from(PHOTO_BUCKET).remove(list);
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/capsules`);
}
