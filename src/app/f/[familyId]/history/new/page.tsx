import { tagPeople } from "@/lib/moments-data";
import { today as todayIn } from "@/lib/moments";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { LifeEventForm } from "./life-event-form";

export default async function NewLifeEventPage({ params }: PageProps<"/f/[familyId]/history/new">) {
  const { familyId } = await params;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/history/new`);
  const thumbs = await photoUrls(data, "thumb");
  return (
    <LifeEventForm familyId={familyId} people={tagPeople(data.people, data.me.person_id, thumbs)} today={todayIn()} />
  );
}
