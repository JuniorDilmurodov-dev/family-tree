import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import type { Gender } from "@/lib/tree/graph";
import { displayName, initials, lifeYears } from "@/lib/tree/person";
import { PersonForm } from "../../../person-form";
import type { RelKind } from "../../../tree-actions";
import { ExistingPicker } from "./existing-picker";

const RELS: RelKind[] = ["parent", "spouse", "child", "sibling"];

/** Uzbek and Russian surnames change with gender: Karimov / Karimova. */
function surnameFor(lastName: string | null, gender: Gender) {
  if (!lastName) return "";
  if (gender === "female" && /(ov|ev|in)$/i.test(lastName)) return `${lastName}a`;
  if (gender === "male" && /(ova|eva|ina)$/i.test(lastName)) return lastName.slice(0, -1);
  return lastName;
}

export default async function AddRelativePage({ params, searchParams }: PageProps<"/f/[familyId]/p/[personId]/add">) {
  const { familyId, personId } = await params;
  const sp = await searchParams;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/p/${personId}/add`);
  const anchor = data.byId.get(personId);
  if (!anchor) notFound();

  const t = await getTranslations("add");
  const tr = await getTranslations("relation");
  const g = data.graph;
  const rel = RELS.includes(sp.rel as RelKind) ? (sp.rel as RelKind) : null;
  const gender: Gender = sp.g === "male" || sp.g === "female" ? sp.g : null;
  const parents = g.parents(personId).map((id) => data.byId.get(id)!);
  const spouses = g.spouses(personId).map((id) => data.byId.get(id)!);
  const base = `/f/${familyId}/p/${personId}/add`;

  const header = (
    <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
      <Link
        href={rel ? base : `/f/${familyId}/p/${personId}`}
        className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
      >
        <span aria-hidden className="text-2xl">←</span> {t("back")}
      </Link>
    </header>
  );

  // Step 1: who to add.
  if (!rel) {
    const options: { rel: RelKind; g: "male" | "female" }[] = [];
    if (parents.length < 2) {
      if (!parents.some((p) => p.gender === "male")) options.push({ rel: "parent", g: "male" });
      if (!parents.some((p) => p.gender === "female")) options.push({ rel: "parent", g: "female" });
    }
    if (anchor.gender !== "male") options.push({ rel: "spouse", g: "male" });
    if (anchor.gender !== "female") options.push({ rel: "spouse", g: "female" });
    options.push({ rel: "child", g: "male" }, { rel: "child", g: "female" });
    options.push({ rel: "sibling", g: "male" }, { rel: "sibling", g: "female" });

    return (
      <div className="flex min-h-full flex-col">
        {header}
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-2 pb-8">
          <h1 className="text-2xl font-bold">{t("whoTitle", { name: anchor.first_name })}</h1>
          <div className="grid grid-cols-2 gap-3">
            {options.map((o) => (
              <Link
                key={`${o.rel}-${o.g}`}
                href={`${base}?rel=${o.rel}&g=${o.g}`}
                className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-3xl bg-white p-3 text-center text-lg font-semibold shadow-sm ring-1 ring-sand hover:ring-leaf"
              >
                <span aria-hidden className="text-3xl">{ICONS[`${o.rel}-${o.g}`]}</span>
                {tr(`${o.rel}.${o.g}`)}
              </Link>
            ))}
          </div>
        </main>
      </div>
    );
  }

  const title = t(`title.${rel}.${gender ?? "unknown"}`, { name: anchor.first_name });

  // A brother or sister is linked through the parents, so a parent comes first.
  if (rel === "sibling" && parents.length === 0) {
    return (
      <div className="flex min-h-full flex-col">
        {header}
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-2 pb-8">
          <h1 className="text-2xl font-bold">{title}</h1>
          <div className="card flex flex-col gap-3">
            <p className="text-lg">{t("siblingNeedsParent", { name: anchor.first_name })}</p>
            <Link href={`${base}?rel=parent&g=male`} className="btn-primary">
              {tr("parent.male")}
            </Link>
            <Link href={`${base}?rel=parent&g=female`} className="btn-secondary">
              {tr("parent.female")}
            </Link>
          </div>
        </main>
      </div>
    );
  }

  if (rel === "parent" && parents.length >= 2) {
    return (
      <div className="flex min-h-full flex-col">
        {header}
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-2 pb-8">
          <p className="card text-lg">{t("hasTwoParents", { name: anchor.first_name })}</p>
        </main>
      </div>
    );
  }

  // People who could be linked instead of typing them again.
  const linked = new Set([personId, ...g.parents(personId), ...g.children(personId), ...g.spouses(personId), ...g.siblings(personId)]);
  if (rel === "parent") for (const d of g.descendants(personId)) linked.add(d);
  if (rel === "child") for (const a of g.ancestors(personId)) linked.add(a);
  const candidatesRaw = data.people
    .filter((p) => !linked.has(p.id))
    .filter((p) => !gender || !p.gender || p.gender === gender);
  const thumbs = await photoUrls(data, "thumb", candidatesRaw.map((p) => p.id));
  const candidates = candidatesRaw.map((p) => ({
    id: p.id,
    name: displayName(p),
    years: lifeYears(p),
    initials: initials(p),
    thumb: thumbs.get(p.id) ?? null,
  }));

  const hidden: Record<string, string> = { rel, anchor: personId };
  const defaultOther = rel === "child" && spouses.length >= 1 ? spouses[0].id : "";
  const marryWith = rel === "parent" && parents.length === 1 ? parents[0] : null;
  const pickerHidden: Record<string, string> = { ...hidden };
  if (defaultOther && spouses.length === 1) pickerHidden.other_parent = defaultOther;
  if (marryWith) pickerHidden.marry_with = marryWith.id;

  const inheritsSurname =
    rel === "sibling" || (rel === "parent" && gender === "male") || (rel === "child" && anchor.gender === "male");
  const lastName = inheritsSurname ? surnameFor(anchor.last_name, gender) : "";

  return (
    <div className="flex min-h-full flex-col">
      {header}
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <h1 className="text-2xl font-bold">{title}</h1>

        {candidates.length > 0 && (
          <ExistingPicker familyId={familyId} people={candidates} hidden={pickerHidden} />
        )}

        <PersonForm
          familyId={familyId}
          hidden={hidden}
          defaults={{ gender, last_name: lastName }}
          compact
          submitLabel={t("save")}
        >
          {rel === "child" && spouses.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-medium">{t("otherParent")}</legend>
              {spouses.map((s) => (
                <label key={s.id} className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-sand bg-white px-4 text-lg">
                  <input type="radio" name="other_parent" value={s.id} defaultChecked={s.id === defaultOther} className="size-6 accent-leaf" />
                  {displayName(s)}
                </label>
              ))}
              <label className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-sand bg-white px-4 text-lg">
                <input type="radio" name="other_parent" value="" className="size-6 accent-leaf" />
                {t("otherParentNone")}
              </label>
            </fieldset>
          )}
          {marryWith && (
            <label className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-sand bg-white px-4 text-lg">
              <input type="checkbox" name="marry_with" value={marryWith.id} defaultChecked className="size-6 accent-leaf" />
              {t("marriedTo", { name: displayName(marryWith) })}
            </label>
          )}
        </PersonForm>
      </main>
    </div>
  );
}

const ICONS: Record<string, string> = {
  "parent-male": "👨",
  "parent-female": "👩",
  "spouse-male": "🤵",
  "spouse-female": "👰",
  "child-male": "👦",
  "child-female": "👧",
  "sibling-male": "👱",
  "sibling-female": "👩‍🦱",
};
