import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackHeader, InnerPage } from "@/components/back-header";
import { requireUser } from "@/lib/auth";
import { capsuleWhen, type CapsuleMeta } from "@/lib/capsules";
import { nameList } from "@/lib/history";
import { dayShort, today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";

/** Time capsules: the ones opened for you, and the ones still sealed (who for, when). */
export default async function CapsulesPage({ params, searchParams }: PageProps<"/f/[familyId]/capsules">) {
  const { familyId } = await params;
  const { sealed } = await searchParams;
  const supabase = await createClient();
  const [user, { data: family }, { data: rows }, { data: people }] = await Promise.all([
    requireUser(`/f/${familyId}/capsules`),
    supabase.from("families").select("id, name").eq("id", familyId).maybeSingle(),
    supabase.rpc("family_capsules", { fid: familyId }),
    supabase.from("persons").select("id, first_name").eq("family_id", familyId),
  ]);
  if (!family) notFound();
  const capsules = (rows ?? []) as CapsuleMeta[];
  const firstName = new Map((people ?? []).map((p) => [p.id as string, p.first_name as string]));
  const t = await getTranslations("capsules");
  const locale = await getLocale();
  const today = todayIn();
  const base = `/f/${familyId}/capsules`;

  const forWhom = (c: CapsuleMeta) =>
    c.for_everyone ? t("forEveryone") : t("forPeople", { names: nameList(c.recipient_ids.map((id) => firstName.get(id) ?? "…"), locale) });
  const opened = capsules.filter((c) => c.is_open && c.can_open).reverse();
  const waiting = capsules.filter((c) => !c.is_open);
  const openedOthers = capsules.filter((c) => c.is_open && !c.can_open).reverse();
  const justSealed = typeof sealed === "string" ? capsules.find((c) => c.id === sealed) : undefined;

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={`/f/${familyId}`} label={family.name} />
      <InnerPage>
        <div className="text-center">
          <p className="text-5xl" aria-hidden>💌</p>
          <h1 className="mt-2 text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("intro")}</p>
        </div>

        {justSealed && (
          <p role="status" className="card bg-leaf-soft text-center text-lg font-semibold text-leaf ring-leaf/20">
            🔒 {t("sealedDone", { date: dayShort(justSealed.opens_on, locale) })}
          </p>
        )}

        <Link href={`${base}/new`} className="btn-primary min-h-16 text-xl">
          + {t("write")}
        </Link>

        {opened.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">{t("openedTitle")}</h2>
            {opened.map((c) => (
              <Link key={c.id} href={`${base}/${c.id}`} className="card flex items-center gap-4 bg-clay text-white ring-clay">
                <span className="text-4xl" aria-hidden>💌</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-lg font-bold">
                    {c.created_by === user.id ? t("fromYou") : t("fromName", { name: c.author_name ?? "…" })}
                  </span>
                  <span className="text-white/85">
                    {t("openedOn", { date: dayShort(c.opens_on, locale) })} · {forWhom(c)}
                  </span>
                </span>
                <span aria-hidden className="text-2xl">→</span>
              </Link>
            ))}
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">{t("waitingTitle")}</h2>
          {waiting.length === 0 && <p className="card text-center text-lg text-muted">{t("empty")}</p>}
          {waiting.map((c) => {
            const mine = c.created_by === user.id;
            const inner = (
              <>
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-sand text-3xl" aria-hidden>
                  🔒
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-lg font-semibold">{forWhom(c)}</span>
                  <span className="text-muted">
                    {t("opensOn", { date: dayShort(c.opens_on, locale) })} · {capsuleWhen(today, c.opens_on, t)}
                  </span>
                  <span className="text-sm text-muted">{mine ? t("fromYou") : t("fromName", { name: c.author_name ?? "…" })}</span>
                </span>
              </>
            );
            return mine ? (
              <Link key={c.id} href={`${base}/${c.id}`} className="card flex items-center gap-4 hover:ring-leaf">
                {inner}
                <span aria-hidden className="text-2xl text-leaf">›</span>
              </Link>
            ) : (
              <div key={c.id} className="card flex items-center gap-4">
                {inner}
              </div>
            );
          })}
        </section>

        {openedOthers.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-bold">{t("openedOthersTitle")}</h2>
            <ul className="card flex flex-col gap-2">
              {openedOthers.map((c) => (
                <li key={c.id} className="flex items-center gap-3 text-muted">
                  <span aria-hidden>📭</span>
                  <span>
                    {forWhom(c)} · {t("openedOn", { date: dayShort(c.opens_on, locale) })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </InnerPage>
    </div>
  );
}
