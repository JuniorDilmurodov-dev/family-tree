import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader, Page } from "@/components/app-header";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { displayName, initials, lifeYears } from "@/lib/tree/person";
import { PersonForm } from "../person-form";
import { MePicker } from "./me-picker";

export default async function WhichOneIsMePage({ params }: PageProps<"/f/[familyId]/me">) {
  const { familyId } = await params;
  const data = await loadFamilyTree(familyId, `/f/${familyId}/me`);
  if (data.me.person_id) redirect(`/f/${familyId}/p/${data.me.person_id}`);

  const t = await getTranslations("me");
  const taken = new Set(data.members.map((m) => m.person_id).filter(Boolean));
  const free = data.people
    .filter((p) => !taken.has(p.id))
    .sort((a, b) => displayName(a).localeCompare(displayName(b)));
  const thumbs = await photoUrls(data, "thumb", free.map((p) => p.id));
  const [first, ...rest] = (data.user.displayName ?? "").split(" ");

  return (
    <>
      <AppHeader />
      <Page>
        <div>
          <h1 className="text-3xl leading-tight font-bold">{t("title")}</h1>
          <p className="mt-2 text-lg text-muted">{t("text")}</p>
        </div>

        {free.length > 0 && (
          <MePicker
            familyId={familyId}
            people={free.map((p) => ({
              id: p.id,
              name: displayName(p),
              years: lifeYears(p),
              initials: initials(p),
              thumb: thumbs.get(p.id) ?? null,
            }))}
          />
        )}

        <details className="group rounded-3xl bg-white shadow-sm ring-1 ring-sand" open={free.length === 0}>
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-5 text-lg font-semibold text-leaf">
            {t("notInTree")}
            <span aria-hidden className="transition group-open:rotate-180">▾</span>
          </summary>
          <div className="px-4 pb-5">
            <PersonForm
              familyId={familyId}
              hidden={{ claim: "1" }}
              defaults={{ first_name: first, last_name: rest.join(" ") }}
              compact
              submitLabel={t("addMe")}
            />
          </div>
        </details>

        <Link href={`/f/${familyId}/tree`} className="btn-ghost">
          {t("later")}
        </Link>
      </Page>
    </>
  );
}
