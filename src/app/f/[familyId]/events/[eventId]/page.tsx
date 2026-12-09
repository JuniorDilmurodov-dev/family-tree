import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackHeader, InnerPage } from "@/components/back-header";
import { ConfirmDelete } from "@/components/confirm-delete";
import { requireUser } from "@/lib/auth";
import { daysBetween, shortTime } from "@/lib/events";
import { nameList } from "@/lib/history";
import { signKeys, thumbKey } from "@/lib/moments-data";
import { dayTitle, today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import { deleteEvent } from "../actions";
import { Rsvp } from "../rsvp";

type Member = { user_id: string; role: string; profiles: { display_name: string | null } | null };

export default async function EventPage({ params }: PageProps<"/f/[familyId]/events/[eventId]">) {
  const { familyId, eventId } = await params;
  if (!isUuid(eventId)) notFound();
  const supabase = await createClient();

  const [user, { data: e }, { data: membersRaw }] = await Promise.all([
    requireUser(`/f/${familyId}/events/${eventId}`),
    supabase
      .from("events")
      .select("id, title, starts_on, starts_at, place, note, created_by, event_rsvps(user_id, answer)")
      .eq("id", eventId)
      .eq("family_id", familyId)
      .maybeSingle(),
    supabase.from("family_members").select("user_id, role, profiles(display_name)").eq("family_id", familyId),
  ]);
  if (!e) notFound();

  // Photos people added on that day are ordinary moments in the calendar.
  const { data: momentRows } = await supabase
    .from("moments")
    .select("id, moment_photos(media(storage_key))")
    .eq("family_id", familyId)
    .eq("happened_on", e.starts_on)
    .order("created_at")
    .order("position", { referencedTable: "moment_photos" });
  const keys = ((momentRows ?? []) as unknown as { moment_photos: { media: { storage_key: string } | null }[] }[]).flatMap((m) =>
    m.moment_photos.flatMap((p) => (p.media ? [p.media.storage_key] : [])),
  );
  const urls = await signKeys(keys.slice(0, 9).map(thumbKey));

  const members = (membersRaw ?? []) as unknown as Member[];
  const me = members.find((m) => m.user_id === user.id);
  const canEdit = me?.role === "owner" || me?.role === "admin" || e.created_by === user.id;
  const nameOf = new Map(members.map((m) => [m.user_id, m.profiles?.display_name ?? "…"]));
  const rsvps = e.event_rsvps as { user_id: string; answer: "yes" | "no" }[];
  const coming = rsvps.filter((r) => r.answer === "yes").map((r) => nameOf.get(r.user_id) ?? "…");
  const notComing = rsvps.filter((r) => r.answer === "no").map((r) => nameOf.get(r.user_id) ?? "…");
  const mine = rsvps.find((r) => r.user_id === user.id)?.answer ?? null;

  const t = await getTranslations("events");
  const locale = await getLocale();
  const today = todayIn();
  const days = daysBetween(today, e.starts_on);
  const base = `/f/${familyId}`;
  const time = shortTime(e.starts_at);

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={`${base}/events`} label={t("title")} />
      <InnerPage>
        <section className="card flex flex-col gap-3 bg-leaf text-white ring-leaf">
          <p className="text-sm font-semibold tracking-wide text-white/80 uppercase">
            {days === 0 ? t("today") : days === 1 ? t("tomorrow") : days > 1 ? t("inDays", { count: days }) : t("past")}
          </p>
          <h1 className="text-3xl leading-tight font-bold">{e.title}</h1>
          <p className="text-lg">
            📅 {dayTitle(e.starts_on, locale)}
            {time && ` · ${time}`}
          </p>
          {e.place && <p className="text-lg">📍 {e.place}</p>}
        </section>

        {e.note && <p className="card text-lg whitespace-pre-line">{e.note}</p>}

        {days >= 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">{t("areYouComing")}</h2>
            <Rsvp familyId={familyId} eventId={e.id} answer={mine} />
          </section>
        )}

        {(days >= 0 || rsvps.length > 0) && (
        <section className="card flex flex-col gap-2">
          <h2 className="text-lg font-bold">{t("comingCount", { count: coming.length })}</h2>
          {coming.length > 0 ? <p className="text-lg">{nameList(coming, locale)}</p> : <p className="text-muted">{t("nobodyYet")}</p>}
          {notComing.length > 0 && (
            <p className="text-muted">
              {t("notComing")}: {nameList(notComing, locale)}
            </p>
          )}
        </section>
        )}

        {days <= 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">📷 {t("photos")}</h2>
            {keys.length > 0 && (
              <Link href={`${base}/moments/${e.starts_on}`} className="grid grid-cols-3 gap-1.5">
                {keys.slice(0, 9).map((k) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={k} src={urls.get(thumbKey(k))} alt="" className="aspect-square w-full rounded-xl bg-sand object-cover" />
                ))}
              </Link>
            )}
            {keys.length > 0 ? (
              <Link href={`${base}/moments/${e.starts_on}`} className="btn-ghost min-h-11">
                {t("seeAllPhotos", { count: keys.length })} →
              </Link>
            ) : (
              <p className="text-muted">{t("photosHint")}</p>
            )}
            <Link href={`${base}/moments/new?date=${e.starts_on}&event=${e.id}`} className={keys.length ? "btn-secondary" : "btn-primary"}>
              + {t("addPhotos")}
            </Link>
          </section>
        )}
        {days > 0 && <p className="text-center text-muted">{t("photosLater")}</p>}

        {canEdit && (
          <div className="flex flex-col gap-2 pt-4">
            <Link href={`${base}/events/${e.id}/edit`} className="btn-ghost">
              ✏️ {t("edit")}
            </Link>
            <ConfirmDelete
              action={deleteEvent.bind(null, familyId, e.id)}
              label={t("delete")}
              question={t("deleteConfirm")}
              yes={t("deleteYes")}
              no={t("deleteNo")}
            />
          </div>
        )}
      </InnerPage>
    </div>
  );
}
