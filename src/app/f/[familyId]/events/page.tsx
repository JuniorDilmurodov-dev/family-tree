import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackHeader, InnerPage } from "@/components/back-header";
import { requireUser } from "@/lib/auth";
import { daysBetween, shortTime } from "@/lib/events";
import { dayShort, dayTitle, today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";

type Row = {
  id: string;
  title: string;
  starts_on: string;
  starts_at: string | null;
  place: string | null;
  event_rsvps: { user_id: string; answer: "yes" | "no" }[];
};

/** Family gatherings: what's coming (with "I'll come"), and the ones that were. */
export default async function EventsPage({ params }: PageProps<"/f/[familyId]/events">) {
  const { familyId } = await params;
  const supabase = await createClient();
  const [user, { data: family }, { data: rows }] = await Promise.all([
    requireUser(`/f/${familyId}/events`),
    supabase.from("families").select("id, name").eq("id", familyId).maybeSingle(),
    supabase
      .from("events")
      .select("id, title, starts_on, starts_at, place, event_rsvps(user_id, answer)")
      .eq("family_id", familyId)
      .order("starts_on")
      .order("starts_at", { nullsFirst: true }),
  ]);
  if (!family) notFound();
  const today = todayIn();
  const events = (rows ?? []) as Row[];
  const upcoming = events.filter((e) => e.starts_on >= today);
  const past = events.filter((e) => e.starts_on < today).reverse();

  const t = await getTranslations("events");
  const locale = await getLocale();
  const base = `/f/${familyId}/events`;

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={`/f/${familyId}`} label={family.name} />
      <InnerPage>
        <div className="text-center">
          <p className="text-5xl" aria-hidden>🎉</p>
          <h1 className="mt-2 text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("intro")}</p>
        </div>

        <Link href={`${base}/new`} className="btn-primary min-h-16 text-xl">
          + {t("plan")}
        </Link>

        {upcoming.length === 0 && <p className="card text-center text-lg text-muted">{t("noneComing")}</p>}
        <ul className="flex flex-col gap-3">
          {upcoming.map((e) => {
            const days = daysBetween(today, e.starts_on);
            const coming = e.event_rsvps.filter((r) => r.answer === "yes").length;
            const mine = e.event_rsvps.find((r) => r.user_id === user.id)?.answer;
            const time = shortTime(e.starts_at);
            return (
              <li key={e.id}>
                <Link href={`${base}/${e.id}`} className="card flex flex-col gap-1 hover:ring-leaf">
                  <span className={`text-sm font-bold ${days <= 1 ? "text-clay" : "text-leaf"}`}>
                    {days === 0 ? t("today") : days === 1 ? t("tomorrow") : t("inDays", { count: days })}
                  </span>
                  <span className="text-xl font-bold">{e.title}</span>
                  <span className="text-muted">
                    {dayTitle(e.starts_on, locale)}
                    {time && ` · ${time}`}
                    {e.place && ` · ${e.place}`}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full bg-leaf-soft px-3 py-1 font-semibold text-leaf">{t("comingCount", { count: coming })}</span>
                    {mine === "yes" && <span className="font-semibold text-leaf">✓ {t("youAreComing")}</span>}
                    {!mine && <span className="font-semibold text-clay">{t("answerPlease")}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        {past.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-bold">{t("pastTitle")}</h2>
            <ul className="card flex flex-col gap-1 p-2">
              {past.map((e) => (
                <li key={e.id}>
                  <Link href={`${base}/${e.id}`} className="flex min-h-14 items-center gap-3 rounded-2xl px-2 hover:bg-cream">
                    <span className="text-2xl" aria-hidden>🎉</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-lg font-semibold">{e.title}</span>
                      <span className="text-sm text-muted">{dayShort(e.starts_on, locale)}</span>
                    </span>
                    <span aria-hidden className="text-2xl text-leaf">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </InnerPage>
    </div>
  );
}
