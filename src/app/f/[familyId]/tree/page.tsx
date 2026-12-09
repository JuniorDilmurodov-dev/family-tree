import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { defaultRoot, loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { birthOrderKey, initials, lifeYears } from "@/lib/tree/person";
import { TreeView, type TreePerson } from "./tree-view";

export default async function TreePage({ params, searchParams }: PageProps<"/f/[familyId]/tree">) {
  const { familyId } = await params;
  const { focus, root } = await searchParams;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/tree`);
  const t = await getTranslations("tree");
  const thumbs = await photoUrls(data, "thumb");

  const people: TreePerson[] = data.people.map((p) => ({
    id: p.id,
    firstName: p.nickname && !p.first_name ? p.nickname : p.first_name,
    lastName: p.last_name,
    gender: p.gender,
    years: lifeYears(p),
    deceased: p.is_deceased,
    thumb: thumbs.get(p.id) ?? null,
    initials: initials(p),
    order: birthOrderKey(p),
  }));

  const requestedRoot = typeof root === "string" && data.byId.has(root) ? root : null;
  const rootId = requestedRoot ?? defaultRoot(data);
  const focusId = typeof focus === "string" && data.byId.has(focus) ? focus : null;
  const meId = data.me.person_id;

  return (
    <div className="fixed inset-0 flex flex-col bg-cream">
      <header className="z-10 flex items-center gap-2 border-b border-sand bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`/f/${familyId}`}
          aria-label={t("back")}
          className="grid size-12 shrink-0 place-items-center rounded-full text-2xl text-leaf hover:bg-leaf-soft"
        >
          ←
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{data.family.name}</h1>
        <Link
          href={`/f/${familyId}/people`}
          className="min-h-11 shrink-0 rounded-full bg-white px-4 leading-11 font-semibold text-leaf ring-1 ring-sand"
        >
          {t("list")}
        </Link>
      </header>

      {!meId && (
        <Link
          href={`/f/${familyId}/me`}
          className="z-10 flex items-center justify-between gap-3 bg-leaf px-4 py-3 font-semibold text-white"
        >
          <span>{t("whoAreYou")}</span>
          <span aria-hidden>→</span>
        </Link>
      )}

      <div className="relative min-h-0 flex-1">
        {rootId ? (
          <TreeView
            key={rootId}
            familyId={familyId}
            people={people}
            rels={data.rels}
            meId={data.people.length > 1 ? meId : null}
            highlightId={meId}
            rootId={rootId}
            focusId={focusId}
          />
        ) : (
          <div className="grid size-full place-items-center p-6 text-center text-muted">{t("empty")}</div>
        )}

        {rootId && data.people.length === 1 && (
          <div className="absolute right-[4.5rem] bottom-[max(1rem,env(safe-area-inset-bottom))] left-3">
            <div className="card flex flex-col gap-3 text-center">
              <p className="text-lg font-semibold">{t("startTitle")}</p>
              <p className="text-muted">{t("startText")}</p>
              <Link href={`/f/${familyId}/p/${rootId}/add`} className="btn-primary">
                {t("addRelatives")}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
