"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { isDay } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

export type EventInput = {
  familyId: string;
  eventId?: string;
  title: string;
  day: string;
  time: string;
  place: string;
  note: string;
};

/** Plan a gathering, or change one. */
export async function saveEvent(input: EventInput): Promise<{ error: string } | undefined> {
  const { familyId, eventId } = input;
  if (!isUuid(familyId) || (eventId !== undefined && !isUuid(eventId))) return { error: "failed" };
  if (!(await getCurrentUser())) return { error: "failed" };
  const title = String(input.title ?? "").trim().slice(0, 120);
  if (!title) return { error: "eventTitle" };
  if (!isDay(input.day) || input.day > "2100-01-01") return { error: "badDate" };
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time ?? "") ? input.time : null;
  const row = {
    title,
    starts_on: input.day,
    starts_at: time,
    place: String(input.place ?? "").trim().slice(0, 200) || null,
    note: String(input.note ?? "").trim().slice(0, 2000) || null,
  };

  const supabase = await createClient();
  let id = eventId;
  if (id) {
    const { data, error } = await supabase.from("events").update(row).eq("id", id).eq("family_id", familyId).select("id");
    if (error || !data?.length) return { error: "cannotEditEvent" };
  } else {
    const { data, error } = await supabase
      .from("events")
      .insert({ ...row, family_id: familyId })
      .select("id")
      .single();
    if (error || !data) return { error: "failed" };
    id = data.id as string;
    // The planner is coming, of course.
    await supabase.from("event_rsvps").insert({ event_id: id, family_id: familyId, answer: "yes" });
  }
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/events/${id}`);
}

export async function deleteEvent(familyId: string, eventId: string) {
  if (!isUuid(familyId) || !isUuid(eventId)) return;
  const supabase = await createClient();
  await supabase.from("events").delete().eq("id", eventId).eq("family_id", familyId);
  revalidatePath(`/f/${familyId}`, "layout");
  redirect(`/f/${familyId}/events`);
}

/** "I'll come" / "I can't come". Tapping the same answer again takes it back. */
export async function setRsvp(familyId: string, eventId: string, answer: "yes" | "no" | null) {
  if (!isUuid(familyId) || !isUuid(eventId)) return;
  const user = await getCurrentUser();
  if (!user) return;
  const supabase = await createClient();
  if (answer === "yes" || answer === "no") {
    await supabase
      .from("event_rsvps")
      .upsert({ event_id: eventId, family_id: familyId, user_id: user.id, answer, updated_at: new Date().toISOString() });
  } else {
    await supabase.from("event_rsvps").delete().eq("event_id", eventId).eq("user_id", user.id);
  }
  revalidatePath(`/f/${familyId}`, "layout");
}
