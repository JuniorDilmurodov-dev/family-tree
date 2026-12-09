import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { tagPeople } from "@/lib/moments-data";
import { isDay, today as todayIn } from "@/lib/moments";
import { MomentEditor } from "../moment-editor";

export default async function NewMomentPage({ params, searchParams }: PageProps<"/f/[familyId]/moments/new">) {
  const { familyId } = await params;
  const { date } = await searchParams;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/moments/new`);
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
      backHref={fixed ? `${base}/${date}` : base}
    />
  );
}
