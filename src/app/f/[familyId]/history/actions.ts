"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { LIFE_KINDS, type LifeKind } from "@/lib/history";
import { isDay } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

export type LifeEventInput = {
  familyId: string;
  kind: LifeKind;
  /** "YYYY" when only the year is known, or "YYYY-MM-DD". */
  when: string;
  title: string;
  personIds: string[];
};

/** Add something that happened (a move, a wedding, a graduation...) to the family history. */
export async function saveLifeEvent(input: LifeEventInput): Promise<{ error: string } | undefined> {
  const { familyId } = input;
  if (!isUuid(familyId) || !LIFE_KINDS.includes(input.kind)) return { error: "failed" };
  if (!(await getCurrentUser())) return { error: "failed" };

  let happenedOn: string;
  let precision: "day" | "year";
  const when = String(input.when ?? "").trim();
  if (/^\d{4}$/.test(when) && Number(when) >= 1800 && Number(when) <= 2100) {
    happenedOn = `${when}-01-01`;
    precision = "year";
  } else if (isDay(when) && when <= "2100-01-01") {
    happenedOn = when;
    precision = "day";
  } else return { error: "badDate" };

  const title = String(input.title ?? "").trim().slice(0, 300) || null;
  if (input.kind === "other" && !title) return { error: "historyWhat" };
  const personIds = [...new Set((input.personIds ?? []).filter(isUuid))].slice(0, 100);

  const supabase = await createClient();
  const { data: created, error } = await supabase
    .from("life_events")
    .insert({ family_id: familyId, kind: input.kind, happened_on: happenedOn, precision, title })
    .select("id")
    .single();
  if (error || !created) return { error: "failed" };
  if (personIds.length) {
    const { error: peopleError } = await supabase
      .from("life_event_people")
      .insert(personIds.map((pid) => ({ event_id: created.id, person_id: pid, family_id: familyId })));
    if (peopleError) {
      await supabase.from("life_events").delete().eq("id", created.id);
      return { error: "failed" };
    }
  }
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/history#y${happenedOn.slice(0, 4)}`);
}

export async function deleteLifeEvent(familyId: string, id: string) {
  if (!isUuid(familyId) || !isUuid(id)) return;
  const supabase = await createClient();
  await supabase.from("life_events").delete().eq("id", id).eq("family_id", familyId);
  revalidatePath(`/f/${familyId}`, "layout");
}
