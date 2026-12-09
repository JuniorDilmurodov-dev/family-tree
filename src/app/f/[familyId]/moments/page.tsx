import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signKeys, thumbKey } from "@/lib/moments-data";
import { addMonths, daysInMonth, monthShort, monthTitle, MONTH_RE, today as todayIn, weekdayMon, weekdayNames } from "@/lib/moments";
import { PickPhotosButton } from "./pick-photos-button";

type MonthRow = {
  happened_on: string;
  moment_photos: { media: { storage_key: string } | null }[];
};

export default async function MomentsPage({ params, searchParams }: PageProps<"/f/[familyId]/moments">) {
  const { familyId } = await params;
  const { m } = await searchParams;
  const today = todayIn();
  const month = typeof m === "string" && MONTH_RE.test(m) && m >= "1800-01" ? m : today.slice(0, 7);
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const supabase = await createClient();

  // One batch: the family, this month's moments with their first photo, and
  // every moment's date (for jumping to other months).
  const [, { data: family }, { data: monthRows }, { data: allDays }] = await Promise.all([
    requireUser(`/f/${familyId}/moments`),
    supabase.from("families").select("id, name").eq("id", familyId).maybeSingle(),
    supabase
      .from("moments")
      .select("happened_on, moment_photos(media(storage_key))")
      .eq("family_id", familyId)
      .gte("happened_on", first)
      .lte("happened_on", last)
      .order("happened_on")
      .order("created_at")
      .order("position", { referencedTable: "moment_photos" })
      .limit(1, { referencedTable: "moment_photos" }),
    supabase.from("moments").select("happened_on").eq("family_id", familyId).order("happened_on", { ascending: false }),
  ]);
  if (!family) notFound();

  // Per day: how many moments, and one picture to show in the square.
  const days = new Map<string, { count: number; key: string | null }>();
  for (const row of (monthRows ?? []) as unknown as MonthRow[]) {
    const d = days.get(row.happened_on) ?? { count: 0, key: null };
    d.count++;
    d.key ??= row.moment_photos[0]?.media?.storage_key ?? null;
    days.set(row.happened_on, d);
  }
  const urls = await signKeys([...days.values()].flatMap((d) => (d.key ? [thumbKey(d.key)] : [])));

  // Months that have moments, newest first, grouped by year.
  const monthCounts = new Map<string, number>();
  for (const r of allDays ?? []) {
    const key = (r.happened_on as string).slice(0, 7);
    monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
  }
  const years = new Map<string, string[]>();
  for (const key of monthCounts.keys()) {
    const y = key.slice(0, 4);
    years.set(y, [...(years.get(y) ?? []), key]);
  }

  const t = await getTranslations("moments");
  const locale = await getLocale();
  const lead = weekdayMon(first);
  const total = daysInMonth(month);
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);
  const base = `/f/${familyId}/moments`;
  const momentsThisMonth = [...days.values()].reduce((s, d) => s + d.count, 0);
  const isFuture = month > today.slice(0, 7);

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link href={`/f/${familyId}`} className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft">
          <span aria-hidden className="text-2xl">←</span> {family.name}
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-1 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <h1 className="text-2xl font-bold">{t("title")}</h1>

        <PickPhotosButton href={`${base}/new`} className="btn-primary min-h-16 text-xl">
          <span aria-hidden className="text-2xl">📷</span> {t("add")}
        </PickPhotosButton>

        <section className="card p-3">
          <div className="mb-2 flex items-center justify-between gap-1">
            <Link
              href={`${base}?m=${addMonths(month, -1)}`}
              aria-label={t("prevMonth")}
              className="grid size-12 place-items-center rounded-full text-2xl text-leaf hover:bg-leaf-soft"
            >
              ‹
            </Link>
            <div className="flex flex-col items-center">
              <h2 className="text-xl font-bold">{monthTitle(month, locale)}</h2>
              <span className="text-sm text-muted">
                {momentsThisMonth ? t("count", { count: momentsThisMonth }) : t("noneThisMonth")}
              </span>
            </div>
            <Link
              href={`${base}?m=${addMonths(month, 1)}`}
              aria-label={t("nextMonth")}
              aria-disabled={isFuture}
              className={`grid size-12 place-items-center rounded-full text-2xl text-leaf hover:bg-leaf-soft ${isFuture ? "pointer-events-none opacity-30" : ""}`}
            >
              ›
            </Link>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {weekdayNames(locale).map((w) => (
              <span key={w} className="pb-1 text-xs font-semibold text-muted">
                {w}
              </span>
            ))}
            {cells.map((day, i) => {
              if (!day) return <span key={`e${i}`} />;
              const info = days.get(day);
              const url = info?.key ? urls.get(thumbKey(info.key)) : undefined;
              const isToday = day === today;
              const n = Number(day.slice(8));
              if (day > today) {
                return (
                  <span key={day} className="grid aspect-square place-items-center rounded-xl text-lg text-muted/40">
                    {n}
                  </span>
                );
              }
              return (
                <Link
                  key={day}
                  href={`${base}/${day}`}
                  aria-label={info ? `${n}: ${t("count", { count: info.count })}` : String(n)}
                  className={`relative grid aspect-square place-items-center overflow-hidden rounded-xl text-lg ${
                    info ? "bg-leaf font-bold text-white" : "hover:bg-cream"
                  } ${isToday ? "ring-2 ring-clay ring-offset-1" : ""}`}
                >
                  {url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
                  )}
                  <span className={url ? "relative rounded-md bg-black/45 px-1.5 text-base leading-6" : "relative"}>{n}</span>
                  {info && info.count > 1 && (
                    <span className="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-clay text-[10px] leading-none font-bold text-white">
                      {info.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>

          {month !== today.slice(0, 7) && (
            <Link href={base} className="btn-ghost mt-1 min-h-11">
              {t("backToToday")}
            </Link>
          )}
        </section>

        {years.size > 0 ? (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">{t("allMoments")}</h2>
            {[...years.entries()].map(([y, months]) => (
              <div key={y} className="flex flex-col gap-2">
                <span className="font-semibold text-muted">{y}</span>
                <div className="flex flex-wrap gap-2">
                  {months.map((key) => (
                    <Link
                      key={key}
                      href={`${base}?m=${key}`}
                      className={`flex min-h-11 items-center gap-1.5 rounded-full px-4 font-semibold ring-2 ${
                        key === month ? "bg-leaf text-white ring-leaf" : "bg-white text-ink ring-sand"
                      }`}
                    >
                      {monthShort(key, locale)}
                      <span className={key === month ? "text-white/80" : "text-muted"}>{monthCounts.get(key)}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ) : (
          <p className="card text-center text-lg text-muted">{t("emptyHint")}</p>
        )}

        <Link href={`${base}/new`} className="btn-ghost">
          ✏️ {t("addWithoutPhotos")}
        </Link>
      </main>
    </div>
  );
}
