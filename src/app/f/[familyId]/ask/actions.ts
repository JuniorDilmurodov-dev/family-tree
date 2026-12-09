"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { MAX_VOICE_BYTES, MAX_VOICE_MS, VOICE_TYPES, type VoiceType } from "@/lib/ask";
import { createClient } from "@/lib/supabase/server";
import { PHOTO_BUCKET } from "@/lib/tree/photo-keys";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export type Voice = { key: string; size: number; durationMs: number; type: VoiceType };

/** Save an answer. The voice file is already uploaded by the browser. */
export async function saveAnswer(input: {
  familyId: string;
  questionId: string;
  text: string;
  voice: Voice | null;
}): Promise<{ error: string } | undefined> {
  const { familyId, questionId } = input;
  if (!isUuid(familyId) || !isUuid(questionId)) return { error: "failed" };
  const user = await getCurrentUser();
  if (!user) return { error: "failed" };

  const body = String(input.text ?? "").trim().slice(0, 5000) || null;
  const v = input.voice;
  const voice =
    v &&
    typeof v.key === "string" &&
    v.key.startsWith(`${familyId}/voice/`) &&
    !v.key.includes("..") &&
    VOICE_TYPES.includes(v.type)
      ? v
      : null;
  if (!body && !voice) return { error: "answerEmpty" };

  const supabase = await createClient();
  const removeFile = () => (voice ? supabase.storage.from(PHOTO_BUCKET).remove([voice.key]) : null);

  const { data: q } = await supabase
    .from("questions")
    .select("id, person_id, answers(id)")
    .eq("id", questionId)
    .eq("family_id", familyId)
    .maybeSingle();
  if (!q) {
    await removeFile();
    return { error: "failed" };
  }
  if ((q.answers as unknown[]).length) {
    await removeFile();
    redirect(`/f/${familyId}/p/${q.person_id}#story`);
  }

  let mediaId: string | null = null;
  const durationMs = voice ? Math.min(Math.max(0, Math.round(Number(voice.durationMs) || 0)), MAX_VOICE_MS + 30_000) : null;
  if (voice) {
    const { data: media, error } = await supabase
      .from("media")
      .insert({
        family_id: familyId,
        kind: "voice",
        storage_key: voice.key,
        mime_type: voice.type,
        size_bytes: Math.min(Number(voice.size) || 0, MAX_VOICE_BYTES * 2),
        duration_ms: durationMs,
      })
      .select("id")
      .single();
    if (error || !media) {
      await removeFile();
      return { error: "failed" };
    }
    mediaId = media.id as string;
  }

  const { error } = await supabase.from("answers").insert({
    family_id: familyId,
    question_id: questionId,
    body,
    voice_media_id: mediaId,
    duration_ms: durationMs,
    recorded_by: user.id,
  });
  if (error) {
    if (mediaId) await supabase.from("media").delete().eq("id", mediaId);
    await removeFile();
    return { error: "failed" };
  }

  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/p/${q.person_id}?answered=1#story`);
}

/** A relative's own question for someone in the family. */
export async function askQuestion(familyId: string, formData: FormData) {
  if (!isUuid(familyId)) return;
  const personId = formData.get("person");
  const body = String(formData.get("body") ?? "").trim().slice(0, 300);
  const user = await getCurrentUser();
  if (!isUuid(personId) || !body || !user) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("questions")
    .insert({ family_id: familyId, person_id: personId, body, asked_by: user.id });
  if (error) console.error("askQuestion", error.message);
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/ask?asked=${personId}`);
}

/** "Another question": this week's question is put aside for the next one. */
export async function skipQuestion(familyId: string, questionId: string) {
  if (!isUuid(familyId) || !isUuid(questionId)) return;
  const supabase = await createClient();
  const { data: next } = await supabase.rpc("skip_question", { qid: questionId });
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(next ? `/f/${familyId}/ask/${next}` : `/f/${familyId}/ask`);
}

/** Delete an answer (and its recording) so it can be answered again. */
export async function deleteAnswer(familyId: string, personId: string, answerId: string) {
  if (!isUuid(familyId) || !isUuid(personId) || !isUuid(answerId)) return;
  const supabase = await createClient();
  const { data: before } = await supabase
    .from("answers")
    .select("id, media(storage_key)")
    .eq("id", answerId)
    .eq("family_id", familyId)
    .maybeSingle();
  const { data: deleted } = await supabase.from("answers").delete().eq("id", answerId).select("id");
  const key = (before?.media as unknown as { storage_key: string } | null)?.storage_key;
  if (deleted?.length && key) await supabase.storage.from(PHOTO_BUCKET).remove([key]);
  revalidatePath(`/f/${familyId}`, "layout");
}

/** Delete a written question that nobody answered yet. */
export async function deleteQuestion(familyId: string, questionId: string) {
  if (!isUuid(familyId) || !isUuid(questionId)) return;
  const supabase = await createClient();
  const { data: q } = await supabase.from("questions").select("answers(id)").eq("id", questionId).maybeSingle();
  if (!q || (q.answers as unknown[]).length) return;
  await supabase.from("questions").delete().eq("id", questionId).eq("family_id", familyId).not("asked_by", "is", null);
  revalidatePath(`/f/${familyId}`, "layout");
}
