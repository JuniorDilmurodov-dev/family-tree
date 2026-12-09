import { tagPeople } from "@/lib/moments-data";
import { today as todayIn } from "@/lib/moments";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { CapsuleForm } from "./capsule-form";

export default async function NewCapsulePage({ params }: PageProps<"/f/[familyId]/capsules/new">) {
  const { familyId } = await params;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/capsules/new`);
  const thumbs = await photoUrls(data, "thumb");
  // Capsules are for the living.
  const living = data.people.filter((p) => !p.is_deceased);
  const people = tagPeople(living, data.me.person_id, thumbs).map((tp) => {
    const p = data.byId.get(tp.id)!;
    return { ...tp, firstName: p.first_name, birthDay: p.birth_date_precision === "day" ? p.birth_date : null };
  });
  return <CapsuleForm familyId={familyId} people={people} today={todayIn()} />;
}
