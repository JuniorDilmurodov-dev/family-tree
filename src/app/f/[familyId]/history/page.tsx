import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BackHeader, InnerPage } from "@/components/back-header";
import { ConfirmDelete } from "@/components/confirm-delete";
import { buildTimeline, byYear, LIFE_ICON, nameList, type EventRow, type LifeEventRow, type MomentRow } from "@/lib/history";
import { signKeys, thumbKey } from "@/lib/moments-data";
import { today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { loadFamilyTree } from "@/lib/tree/data";
import { displayName, formatDate } from "@/lib/tree/person";
import { deleteLifeEvent } from "./actions";

/** One scrolling history of the whole family, oldest first. */
export default async function HistoryPage({ params }: PageProps<"/f/[familyId]/history">) {
  const { familyId } = await params;
  const supabase = await createClient();
  const [data, { data: lifeRows }, { data: momentRows }, { data: eventRows }] = await Promise.all([
    loadFamilyTree(familyId, `/f/${familyId}/history`),
    supabase
      .from("life_events")
      .select("id, kind, happened_on, precision, title, created_by, life_event_people(person_id)")
      .eq("family_id", familyId),
    supabase
      .from("moments")
      .select("id, happened_on, title, note, moment_people(person_id), moment_photos(media(storage_key))")
      .eq("family_id", familyId)
      .order("position", { referencedTable: "moment_photos" })
      .limit(1, { referencedTable: "moment_photos" }),
    supabase.from("events").select("id, title, starts_on").eq("family_id", familyId),
  ]);
  const today = todayIn();
  const items = buildTimeline(
    data.people,
    (lifeRows ?? []) as unknown as LifeEventRow[],
    (momentRows ?? []) as unknown as MomentRow[],
    (eventRows ?? []) as EventRow[],
    today,
  );
  const thumbs = await signKeys(items.flatMap((i) => (i.type === "moment" && i.photoKey ? [thumbKey(i.photoKey)] : [])));
  const years = byYear(items);

  const t = await getTranslations("history");
  const locale = await getLocale();
  const base = `/f/${familyId}`;
  const names = (ps: { first_name: string; last_name: string | null }[]) => nameList(ps.map(displayName), locale);

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={base} label={data.family.name} />
      <InnerPage>
        <div className="text-center">
          <p className="text-5xl" aria-hidden>📜</p>
          <h1 className="mt-2 text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("intro")}</p>
        </div>

        <Link href={`${base}/history/new`} className="btn-primary min-h-16 text-xl">
          + {t("add")}
        </Link>

        {years.length === 0 && <p className="card text-center text-lg text-muted">{t("empty")}</p>}
        {years.length > 3 && (
          <a href="#now" className="btn-ghost min-h-11">
            ↓ {t("jumpToNow")}
          </a>
        )}

        <ol className="flex flex-col">
          {years.map(({ year, items }) => (
            <li key={year} id={`y${year}`} className="flex scroll-mt-16 flex-col">
              <h2 className="sticky top-16 z-[5] -mx-1 mb-1 self-start rounded-full bg-leaf px-4 py-1 text-lg font-bold text-white shadow-sm">
                {year}
              </h2>
              <ul className="mb-4 ml-5 flex flex-col gap-2 border-l-4 border-leaf-soft pl-4">
                {items.map((it) => {
                  const when = formatDate(it.date, it.precision, locale);
                  if (it.type === "birth" || it.type === "death") {
                    const p = it.person;
                    return (
                      <li key={`${it.type}-${p.id}`}>
                        <Link href={`${base}/p/${p.id}`} className="card flex items-center gap-3 p-3 hover:ring-leaf">
                          <span className="text-3xl" aria-hidden>{it.type === "birth" ? "👶" : "🕯️"}</span>
                          <span className="flex min-w-0 flex-col">
                            <span className="text-lg font-semibold">
                              {it.type === "birth" ? t("born", { name: displayName(p) }) : t("died", { name: displayName(p) })}
                            </span>
                            <span className="text-sm text-muted">
                              {when}
                              {it.type === "birth" && p.birth_place ? ` · ${p.birth_place}` : ""}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  }
                  if (it.type === "life") {
                    const e = it.event;
                    const canDelete = data.isAdmin || e.created_by === data.user.id;
                    return (
                      <li key={`life-${e.id}`} className="card flex flex-col gap-1 p-3">
                        <div className="flex items-center gap-3">
                          <span className="text-3xl" aria-hidden>{LIFE_ICON[e.kind]}</span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="text-lg font-semibold">{e.title || t(`kind.${e.kind}`)}</span>
                            <span className="text-sm text-muted">
                              {e.title ? `${t(`kind.${e.kind}`)} · ` : ""}
                              {when}
                            </span>
                          </span>
                        </div>
                        {it.people.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pl-11">
                            {it.people.map((p) => (
                              <Link key={p.id} href={`${base}/p/${p.id}`} className="min-h-9 rounded-full bg-leaf-soft px-3 leading-9 font-semibold text-leaf">
                                {displayName(p)}
                              </Link>
                            ))}
                          </div>
                        )}
                        {canDelete && (
                          <details className="pl-11 text-sm">
                            <summary className="min-h-9 cursor-pointer leading-9 text-muted">{t("more")}</summary>
                            <ConfirmDelete
                              action={deleteLifeEvent.bind(null, familyId, e.id)}
                              label={t("delete")}
                              question={t("deleteConfirm")}
                              yes={t("deleteYes")}
                              no={t("deleteNo")}
                            />
                          </details>
                        )}
                      </li>
                    );
                  }
                  if (it.type === "moment") {
                    const m = it.moment;
                    const thumb = it.photoKey ? thumbs.get(thumbKey(it.photoKey)) : undefined;
                    return (
                      <li key={`m-${m.id}`}>
                        <Link href={`${base}/moments/${m.happened_on}`} className="card flex items-center gap-3 p-3 hover:ring-leaf">
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumb} alt="" loading="lazy" className="size-16 shrink-0 rounded-2xl object-cover" />
                          ) : (
                            <span className="text-3xl" aria-hidden>📅</span>
                          )}
                          <span className="flex min-w-0 flex-col">
                            <span className="line-clamp-2 text-lg font-semibold">{m.title || m.note || t("moment")}</span>
                            <span className="text-sm text-muted">
                              {when}
                              {it.people.length > 0 && ` · ${it.people.length > 4 ? t("peopleCount", { count: it.people.length }) : names(it.people)}`}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  }
                  return (
                    <li key={`g-${it.event.id}`}>
                      <Link href={`${base}/events/${it.event.id}`} className="card flex items-center gap-3 p-3 hover:ring-leaf">
                        <span className="text-3xl" aria-hidden>🎉</span>
                        <span className="flex min-w-0 flex-col">
                          <span className="text-lg font-semibold">{it.event.title}</span>
                          <span className="text-sm text-muted">{when}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
        <p id="now" className="scroll-mt-16 text-center text-muted">
          {t("now")}
        </p>
      </InnerPage>
    </div>
  );
}
