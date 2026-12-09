import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { displayName } from "@/lib/tree/person";
import { PersonForm } from "../../../person-form";
import { ClaimButton } from "../../../claim-button";
import { DeletePersonButton, RemoveLinkButton } from "./edit-buttons";

export default async function EditPersonPage({ params }: PageProps<"/f/[familyId]/p/[personId]/edit">) {
  const { familyId, personId } = await params;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/p/${personId}/edit`);
  const person = data.byId.get(personId);
  if (!person) notFound();

  const t = await getTranslations("person");
  const tr = await getTranslations("relation");
  const photo = (await photoUrls(data, "full", [personId])).get(personId) ?? null;

  // Each link, described from this person's side ("Father: Karim").
  const links = data.rels
    .filter((r) => r.a === personId || r.b === personId)
    .map((r) => {
      const otherId = r.a === personId ? r.b : r.a;
      const other = data.byId.get(otherId);
      const kind = r.kind === "spouse" ? "spouse" : r.a === personId ? "child" : "parent";
      return { id: r.id, label: tr(`${kind}.${other?.gender ?? "unknown"}`), name: other ? displayName(other) : "?" };
    });

  const canDelete = data.isAdmin || person.created_by === data.user.id;
  const isMe = data.me.person_id === personId;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`/f/${familyId}/p/${personId}`}
          className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
        >
          <span aria-hidden className="text-2xl">←</span> {t("cancel")}
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <h1 className="text-2xl font-bold">{t("editTitle", { name: person.first_name })}</h1>
        <PersonForm familyId={familyId} person={person} photoUrl={photo} submitLabel={t("save")} />

        {links.length > 0 && (
          <section className="card flex flex-col gap-3">
            <h2 className="text-lg font-bold">{t("links")}</h2>
            <p className="text-sm text-muted">{t("linksHint")}</p>
            <ul className="flex flex-col gap-2">
              {links.map((l) => (
                <li key={l.id} className="flex min-h-12 items-center gap-3">
                  <span className="flex-1">
                    <span className="text-muted">{l.label}:</span> <span className="font-semibold">{l.name}</span>
                  </span>
                  <RemoveLinkButton familyId={familyId} relationshipId={l.id} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {isMe && (
          <ClaimButton familyId={familyId} personId={null} label={t("notMe")} className="btn-ghost" />
        )}
        {canDelete && <DeletePersonButton familyId={familyId} personId={personId} name={person.first_name} />}
      </main>
    </div>
  );
}
