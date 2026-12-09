"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export async function addMemory(familyId: string, personId: string, formData: FormData) {
  if (!isUuid(familyId) || !isUuid(personId)) return;
  const body = String(formData.get("body") ?? "").trim().slice(0, 2000);
  const user = await getCurrentUser();
  if (!body || !user) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("memories")
    .insert({ family_id: familyId, person_id: personId, body, author: user.id });
  if (error) console.error("addMemory", error.message);
  revalidatePath(`/f/${familyId}/p/${personId}`);
}

export async function deleteMemory(familyId: string, personId: string, memoryId: string) {
  if (!isUuid(familyId) || !isUuid(personId) || !isUuid(memoryId)) return;
  const supabase = await createClient();
  await supabase.from("memories").delete().eq("id", memoryId).eq("family_id", familyId);
  revalidatePath(`/f/${familyId}/p/${personId}`);
}
