import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { displayName, initials, lifeYears } from "@/lib/tree/person";
import { PeopleList } from "./people-list";

export default async function PeoplePage({ params }: PageProps<"/f/[familyId]/people">) {
  const { familyId } = await params;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/people`);
  const t = await getTranslations("tree");
  const thumbs = await photoUrls(data, "thumb");
  const people = [...data.people]
    .sort((a, b) => displayName(a).localeCompare(displayName(b)))
    .map((p) => ({
      id: p.id,
      name: displayName(p),
      years: lifeYears(p),
      initials: initials(p),
      thumb: thumbs.get(p.id) ?? null,
      isMe: p.id === data.me.person_id,
    }));

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`/f/${familyId}/tree`}
          className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
        >
          <span aria-hidden className="text-2xl">←</span> {t("title")}
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 pt-2 pb-8">
        <h1 className="text-2xl font-bold">{t("everyone", { count: people.length })}</h1>
        <PeopleList familyId={familyId} people={people} />
      </main>
    </div>
  );
}
