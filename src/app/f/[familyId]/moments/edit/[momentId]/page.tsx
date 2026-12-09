import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { signKeys, tagPeople, thumbKey } from "@/lib/moments-data";
import { today as todayIn } from "@/lib/moments";
import { MomentEditor } from "../../moment-editor";

type Row = {
  id: string;
  happened_on: string;
  title: string | null;
  note: string | null;
  created_by: string | null;
  moment_photos: { media: { id: string; storage_key: string } | null }[];
  moment_people: { person_id: string }[];
};

export default async function EditMomentPage({ params }: PageProps<"/f/[familyId]/moments/edit/[momentId]">) {
  const { familyId, momentId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(momentId)) notFound();
  const supabase = await createClient();
  const [data, { data: row }] = await Promise.all([
    loadFamilyTree(familyId, `/f/${familyId}/moments/edit/${momentId}`),
    supabase
      .from("moments")
      .select("id, happened_on, title, note, created_by, moment_photos(media(id, storage_key)), moment_people(person_id)")
      .eq("id", momentId)
      .eq("family_id", familyId)
      .order("position", { referencedTable: "moment_photos" })
      .maybeSingle(),
  ]);
  if (!row) notFound();
  const moment = row as unknown as Row;
  const base = `/f/${familyId}/moments`;
  if (!data.isAdmin && moment.created_by !== data.user.id) redirect(`${base}/${moment.happened_on}`);

  const media = moment.moment_photos.flatMap((p) => (p.media ? [p.media] : []));
  const [thumbs, photoThumbs] = await Promise.all([
    photoUrls(data, "thumb"),
    signKeys(media.map((m) => thumbKey(m.storage_key))),
  ]);

  return (
    <MomentEditor
      familyId={familyId}
      people={tagPeople(data.people, data.me.person_id, thumbs)}
      day={moment.happened_on}
      dayFixed
      today={todayIn()}
      backHref={`${base}/${moment.happened_on}`}
      moment={{
        id: moment.id,
        title: moment.title ?? "",
        note: moment.note ?? "",
        personIds: moment.moment_people.map((p) => p.person_id),
        photos: media.map((m) => ({ mediaId: m.id, thumb: photoThumbs.get(thumbKey(m.storage_key)) ?? null })),
      }}
    />
  );
}
