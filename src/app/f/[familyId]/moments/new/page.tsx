import { createClient } from "@/lib/supabase/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { tagPeople } from "@/lib/moments-data";
import { isDay, today as todayIn } from "@/lib/moments";
import { MomentEditor } from "../moment-editor";

export default async function NewMomentPage({ params, searchParams }: PageProps<"/f/[familyId]/moments/new">) {
  const { familyId } = await params;
  const { date, event } = await searchParams;
  const supabase = await createClient();
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const eventId = typeof event === "string" && UUID.test(event) ? event : null;
  // From a gathering: start with its name and the people who said they would come.
  const [data, { data: ev }] = await Promise.all([
    loadFamilyTree(familyId, `/f/${familyId}/moments/new`),
    eventId
      ? supabase.from("events").select("title, starts_on, event_rsvps(user_id, answer)").eq("id", eventId).eq("family_id", familyId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const coming = new Set(
    ((ev?.event_rsvps ?? []) as { user_id: string; answer: string }[]).filter((r) => r.answer === "yes").map((r) => r.user_id),
  );
  const initialPeople = data.members.flatMap((m) => (m.person_id && coming.has(m.user_id) ? [m.person_id] : []));
  const thumbs = await photoUrls(data, "thumb");
  const today = todayIn();
  const fixed = isDay(date) && date <= today;
  const base = `/f/${familyId}/moments`;

  return (
    <MomentEditor
      familyId={familyId}
      people={tagPeople(data.people, data.me.person_id, thumbs)}
      day={fixed ? date : today}
      dayFixed={fixed}
      today={today}
      backHref={eventId ? `/f/${familyId}/events/${eventId}` : fixed ? `${base}/${date}` : base}
      initialTitle={ev?.title}
      initialPeople={initialPeople}
    />
  );
}
