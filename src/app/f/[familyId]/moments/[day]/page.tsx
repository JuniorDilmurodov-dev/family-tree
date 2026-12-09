import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signKeys, thumbKey } from "@/lib/moments-data";
import { dayShort, dayTitle, isDay, today as todayIn } from "@/lib/moments";
import { Gallery } from "./gallery";

type Row = {
  id: string;
  title: string | null;
  note: string | null;
  created_by: string | null;
  moment_photos: { position: number; media: { id: string; storage_key: string; width: number | null; height: number | null } | null }[];
  moment_people: { persons: { id: string; first_name: string; last_name: string | null } | null }[];
};

export default async function MomentDayPage({ params }: PageProps<"/f/[familyId]/moments/[day]">) {
  const { familyId, day } = await params;
  if (!isDay(day)) notFound();
  const supabase = await createClient();

  const [user, { data: family }, { data: rows }, { data: prev }, { data: next }, { data: roles }, { data: dayEvents }] = await Promise.all([
    requireUser(`/f/${familyId}/moments/${day}`),
    supabase.from("families").select("id, name").eq("id", familyId).maybeSingle(),
    supabase
      .from("moments")
      .select(
        "id, title, note, created_by, moment_photos(position, media(id, storage_key, width, height)), moment_people(persons(id, first_name, last_name))",
      )
      .eq("family_id", familyId)
      .eq("happened_on", day)
      .order("created_at")
      .order("position", { referencedTable: "moment_photos" }),
    supabase
      .from("moments")
      .select("happened_on")
      .eq("family_id", familyId)
      .lt("happened_on", day)
      .order("happened_on", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("moments")
      .select("happened_on")
      .eq("family_id", familyId)
      .gt("happened_on", day)
      .order("happened_on")
      .limit(1)
      .maybeSingle(),
    supabase.from("family_members").select("user_id, role").eq("family_id", familyId),
    supabase.from("events").select("id, title").eq("family_id", familyId).eq("starts_on", day),
  ]);
  if (!family) notFound();

  const moments = (rows ?? []) as unknown as Row[];
  const me = (roles ?? []).find((r) => r.user_id === user.id);
  const isAdmin = me?.role === "owner" || me?.role === "admin";
  const keys = moments.flatMap((m) => m.moment_photos.flatMap((p) => (p.media ? [p.media.storage_key] : [])));
  const urls = await signKeys(keys.flatMap((k) => [k, thumbKey(k)]));

  const t = await getTranslations("moments");
  const locale = await getLocale();
  const base = `/f/${familyId}/moments`;
  const today = todayIn();

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`${base}?m=${day.slice(0, 7)}`}
          className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
        >
          <span aria-hidden className="text-2xl">←</span> {t("calendar")}
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-1 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <h1 className="text-2xl font-bold">{dayTitle(day, locale)}</h1>

        {(dayEvents ?? []).map((e) => (
          <Link key={e.id} href={`/f/${familyId}/events/${e.id}`} className="card flex items-center gap-3 p-3 hover:ring-leaf">
            <span className="text-3xl" aria-hidden>🎉</span>
            <span className="flex-1 text-lg font-semibold">{e.title}</span>
            <span aria-hidden className="text-2xl text-leaf">›</span>
          </Link>
        ))}

        {moments.length === 0 && <p className="card text-center text-lg text-muted">{t("nothingThisDay")}</p>}

        {moments.map((m) => {
          const photos = m.moment_photos.flatMap((p) =>
            p.media
              ? [
                  {
                    id: p.media.id,
                    thumb: urls.get(thumbKey(p.media.storage_key)) ?? null,
                    full: urls.get(p.media.storage_key) ?? null,
                  },
                ]
              : [],
          );
          const people = m.moment_people.flatMap((x) => (x.persons ? [x.persons] : []));
          const canEdit = isAdmin || m.created_by === user.id;
          return (
            <article key={m.id} className="card flex flex-col gap-4 p-3">
              {m.title && <h2 className="px-2 pt-1 text-xl font-bold">{m.title}</h2>}
              {photos.length > 0 && <Gallery photos={photos} closeLabel={t("close")} />}
              {m.note && <p className="px-2 text-lg whitespace-pre-line">{m.note}</p>}
              {people.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 px-1">
                  <span className="text-sm text-muted">{t("whoWasThereShort")}</span>
                  {people.map((p) => (
                    <Link
                      key={p.id}
                      href={`/f/${familyId}/p/${p.id}`}
                      className="min-h-10 rounded-full bg-leaf-soft px-3 leading-10 font-semibold text-leaf"
                    >
                      {[p.first_name, p.last_name].filter(Boolean).join(" ")}
                    </Link>
                  ))}
                </div>
              )}
              {canEdit && (
                <Link href={`${base}/edit/${m.id}`} className="btn-ghost min-h-11">
                  ✏️ {t("edit")}
                </Link>
              )}
            </article>
          );
        })}

        {day <= today && (
          <Link href={`${base}/new?date=${day}`} className={moments.length ? "btn-secondary" : "btn-primary"}>
            + {t("addThisDay")}
          </Link>
        )}

        {(prev || next) && (
          <nav className="grid grid-cols-2 gap-3">
            {prev ? (
              <Link href={`${base}/${prev.happened_on}`} className="card flex flex-col p-3 text-left">
                <span className="text-sm text-muted">‹ {t("earlier")}</span>
                <span className="font-semibold">{dayShort(prev.happened_on, locale)}</span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link href={`${base}/${next.happened_on}`} className="card flex flex-col p-3 text-right">
                <span className="text-sm text-muted">{t("later")} ›</span>
                <span className="font-semibold">{dayShort(next.happened_on, locale)}</span>
              </Link>
            )}
          </nav>
        )}
      </main>
    </div>
  );
}
