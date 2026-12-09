import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { displayName, initials, lifeYears } from "@/lib/tree/person";

/** Everyone in the family who has passed away, each with their page of memories. */
export default async function MemorialPage({ params }: PageProps<"/f/[familyId]/memorial">) {
  const { familyId } = await params;
  const supabase = await createClient();
  const [data, { data: memoryRows }] = await Promise.all([
    loadFamilyTree(familyId, `/f/${familyId}/memorial`),
    supabase.from("memories").select("person_id").eq("family_id", familyId),
  ]);
  const t = await getTranslations("memorial");
  const tc = await getTranslations("common");
  const counts = new Map<string, number>();
  for (const m of memoryRows ?? []) counts.set(m.person_id, (counts.get(m.person_id) ?? 0) + 1);

  const gone = data.people
    .filter((p) => p.is_deceased)
    .sort((a, b) => (b.death_date ?? "").localeCompare(a.death_date ?? ""));
  const thumbs = await photoUrls(data, "thumb", gone.map((p) => p.id));

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`/f/${familyId}`}
          className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
        >
          <span aria-hidden className="text-2xl">←</span> {tc("back")}
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 pt-2 pb-8">
        <div className="text-center">
          <p className="text-5xl" aria-hidden>🕯️</p>
          <h1 className="mt-2 text-3xl font-bold">{t("cardTitle")}</h1>
          <p className="mt-1 text-lg text-muted">{t("listText")}</p>
        </div>
        {gone.length === 0 && <p className="text-center text-muted">{t("listEmpty")}</p>}
        <ul className="flex flex-col gap-3">
          {gone.map((p) => (
            <li key={p.id}>
              <Link href={`/f/${familyId}/p/${p.id}`} className="card flex items-center gap-4 hover:ring-leaf">
                <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-sand text-xl font-bold text-muted">
                  {thumbs.get(p.id) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbs.get(p.id)} alt="" className="size-full object-cover grayscale-[40%]" />
                  ) : (
                    initials(p)
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-xl font-semibold">{displayName(p)}</span>
                  {lifeYears(p) && <span className="text-muted tabular-nums">{lifeYears(p)}</span>}
                  <span className="text-sm text-muted">{t("memoryCount", { count: counts.get(p.id) ?? 0 })}</span>
                </span>
                <span aria-hidden className="text-2xl text-leaf">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
