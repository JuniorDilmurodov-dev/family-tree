import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { FamilyGraph } from "@/lib/tree/graph";
import { PHOTO_BUCKET } from "@/lib/tree/photo-keys";
import { age, type Person } from "@/lib/tree/person";
import type { Question } from "./ask";

export type Answer = {
  id: string;
  body: string | null;
  duration_ms: number | null;
  recorded_by: string | null;
  created_at: string;
  media: { storage_key: string } | null;
};
export type QuestionWithAnswer = Question & { answers: Answer[] };

export const QUESTION_COLUMNS =
  "id, person_id, bank_id, body, week, asked_by, created_at, answers(id, body, duration_ms, recorded_by, created_at, media(storage_key))";

/** Who gets a weekly question: alive, and 50 or older or already a grandparent (same rule as the database). */
export function isElder(p: Person, graph: FamilyGraph, today = new Date()) {
  if (p.is_deceased) return false;
  const a = age(p, today);
  if (a !== null && a >= 50) return true;
  return graph.children(p.id).some((c) => graph.children(c).length > 0);
}

/** Questions that are waiting (not skipped, not answered), with this week's first. */
export function openQuestions(rows: QuestionWithAnswer[]) {
  return rows
    .filter((q) => !q.answers.length)
    .sort((a, b) => Number(Boolean(b.week)) - Number(Boolean(a.week)) || b.created_at.localeCompare(a.created_at));
}

/** Answered questions, newest answer first. */
export function answered(rows: QuestionWithAnswer[]) {
  return rows
    .filter((q) => q.answers.length)
    .sort((a, b) => b.answers[0].created_at.localeCompare(a.answers[0].created_at));
}

/** Short-lived links to voice answers, by answer id. */
export async function voiceUrls(rows: QuestionWithAnswer[]) {
  const withVoice = rows.flatMap((q) => q.answers).filter((a) => a.media?.storage_key);
  const out = new Map<string, string>();
  if (!withVoice.length) return out;
  const supabase = await createClient();
  const { data } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls(
      withVoice.map((a) => a.media!.storage_key),
      60 * 60 * 6,
    );
  data?.forEach((s, i) => {
    if (s.signedUrl) out.set(withVoice[i].id, s.signedUrl);
  });
  return out;
}
