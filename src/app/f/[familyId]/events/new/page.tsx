import { requireUser } from "@/lib/auth";
import { today as todayIn } from "@/lib/moments";
import { EventForm } from "../event-form";

export default async function NewEventPage({ params }: PageProps<"/f/[familyId]/events/new">) {
  const { familyId } = await params;
  await requireUser(`/f/${familyId}/events/new`);
  return <EventForm familyId={familyId} today={todayIn()} backHref={`/f/${familyId}/events`} />;
}
