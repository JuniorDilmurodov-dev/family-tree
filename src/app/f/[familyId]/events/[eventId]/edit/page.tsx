import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import { EventForm } from "../../event-form";

export default async function EditEventPage({ params }: PageProps<"/f/[familyId]/events/[eventId]/edit">) {
  const { familyId, eventId } = await params;
  if (!isUuid(eventId)) notFound();
  const supabase = await createClient();
  const [, { data: e }] = await Promise.all([
    requireUser(`/f/${familyId}/events/${eventId}/edit`),
    supabase.from("events").select("id, title, starts_on, starts_at, place, note").eq("id", eventId).eq("family_id", familyId).maybeSingle(),
  ]);
  if (!e) notFound();
  return (
    <EventForm
      familyId={familyId}
      today={todayIn()}
      backHref={`/f/${familyId}/events/${eventId}`}
      event={{ id: e.id, title: e.title, day: e.starts_on, time: e.starts_at?.slice(0, 5) ?? "", place: e.place ?? "", note: e.note ?? "" }}
    />
  );
}
