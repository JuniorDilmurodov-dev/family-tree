import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackHeader, InnerPage } from "@/components/back-header";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type Day = { day: string; people?: number; views?: number; visitors?: number; signed_in?: number; new_accounts?: number };

type FamilyStats = {
  today: string;
  members: { user_id: string; name: string | null; role: string; joined_at: string; last_at: string | null; days_30: number; views_30: number }[];
  daily: Day[];
  sections: { section: string; views: number; people: number }[];
  content: Record<"people" | "moments" | "photos" | "stories" | "events" | "history" | "capsules" | "storage_bytes", number>;
};

type SiteStats = {
  today: string;
  totals: Record<
    "accounts" | "families" | "people" | "moments" | "photos" | "stories" | "visitors_30" | "visitors_today" | "storage_bytes" | "database_bytes",
    number
  >;
  daily: Day[];
  areas: { area: string; visitors: number }[];
  devices: { device: string; visitors: number }[];
  sources: { source: string; visitors: number }[];
  families: { id: string; name: string; members: number; people: number; last_at: string | null; active_7: number }[];
  accounts: { id: string; name: string | null; created_at: string; last_at: string | null; days_30: number; families: string | null }[];
};

const SECTIONS = ["home", "tree", "p", "people", "moments", "ask", "history", "events", "capsules", "memorial", "me", "stats", "other"];
const AREAS = ["landing", "login", "join", "family", "other"];
const DEVICES = ["phone", "tablet", "computer", "app", "unknown"];

/** Who uses the site and how. Family admins see their family; the site owner also sees the whole site. */
export default async function StatsPage({ params }: PageProps<"/f/[familyId]/stats">) {
  const { familyId } = await params;
  const supabase = await createClient();
  const [, { data: famRaw }, { data: siteRaw }] = await Promise.all([
    requireUser(`/f/${familyId}/stats`),
    supabase.rpc("family_stats", { fid: familyId }),
    supabase.rpc("site_stats"),
  ]);
  const fam = famRaw as FamilyStats | null;
  const site = siteRaw as SiteStats | null;
  if (!fam && !site) notFound();

  const t = await getTranslations("stats");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const lang = locale === "uz" ? "uz-Latn" : locale;
  const today = (fam ?? site)!.today;

  // "today 14:05", "yesterday 09:12", "5 days ago", "never".
  const time = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tashkent" });
  const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  const daysAgo = (day: string) => Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  const lastSeen = (iso: string | null) => {
    if (!iso) return t("never");
    const n = daysAgo(dayOf(iso));
    if (n <= 0) return t("todayAt", { time: time.format(new Date(iso)) });
    if (n === 1) return t("yesterdayAt", { time: time.format(new Date(iso)) });
    return t("daysAgo", { count: n });
  };
  const dateLabel = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
  const mb = (bytes: number) => t("mb", { value: (bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) });

  return (
    <>
      <BackHeader href={`/f/${familyId}`} label={tc("back")} />
      <InnerPage>
        <div className="text-center">
          <p className="text-5xl" aria-hidden>📊</p>
          <h1 className="mt-2 text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("subtitle")}</p>
        </div>

        {fam && (
          <>
            <h2 className="pt-2 text-2xl font-bold">{t("familyTitle")}</h2>
            <div className="grid grid-cols-2 gap-3">
              <Tile value={fam.members.filter((m) => m.last_at && daysAgo(dayOf(m.last_at)) === 0).length} label={t("activeToday")} />
              <Tile value={fam.members.filter((m) => m.days_30 > 0).length} label={t("active30", { total: fam.members.length })} />
            </div>

            <BarChart
              title={t("familyDaily")}
              days={fam.daily}
              value={(d) => d.people ?? 0}
              tip={(d) => `${dateLabel(d.day)}: ${t("peopleN", { count: d.people ?? 0 })}`}
              dateLabel={dateLabel}
            />

            <section className="card flex flex-col gap-3">
              <h3 className="text-xl font-bold">{t("whoVisits")}</h3>
              <ul className="flex flex-col gap-2">
                {fam.members.map((m) => (
                  <li key={m.user_id} className="flex min-h-14 items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-leaf-soft text-lg font-bold text-leaf">
                      {(m.name ?? "…").charAt(0).toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-lg font-semibold">{m.name ?? "…"}</span>
                      <span className="text-sm text-muted">{lastSeen(m.last_at)}</span>
                    </span>
                    <span className="shrink-0 text-right text-sm text-muted">
                      <span className="block text-lg font-bold text-ink">{m.days_30}</span>
                      {t("daysShort")}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted">{t("daysHint")}</p>
            </section>

            {fam.sections.length > 0 && (
              <ListCard
                title={t("popular")}
                rows={fam.sections.map((s) => ({
                  label: t(`section.${SECTIONS.includes(s.section) ? s.section : "other"}`),
                  value: s.views,
                }))}
                unit={(n) => t("opens", { count: n })}
              />
            )}

            <section className="card flex flex-col gap-3">
              <h3 className="text-xl font-bold">{t("content")}</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                {(["people", "moments", "photos", "stories", "events", "history", "capsules"] as const).map((k) => (
                  <div key={k} className="flex flex-col">
                    <dt className="text-sm text-muted">{t(`c.${k}`)}</dt>
                    <dd className="text-2xl font-bold">{fam.content[k]}</dd>
                  </div>
                ))}
                <div className="flex flex-col">
                  <dt className="text-sm text-muted">{t("storage")}</dt>
                  <dd className="text-2xl font-bold">{mb(fam.content.storage_bytes)}</dd>
                </div>
              </dl>
            </section>
          </>
        )}

        {site && (
          <>
            <h2 className="pt-4 text-2xl font-bold">{t("siteTitle")}</h2>
            <p className="-mt-3 text-muted">{t("siteOnlyYou")}</p>
            <div className="grid grid-cols-2 gap-3">
              <Tile value={site.totals.visitors_today} label={t("visitorsToday")} />
              <Tile value={site.totals.visitors_30} label={t("visitors30")} />
              <Tile value={site.totals.accounts} label={t("accounts")} />
              <Tile value={site.totals.families} label={t("families")} />
            </div>

            <BarChart
              title={t("siteDaily")}
              days={site.daily}
              value={(d) => d.visitors ?? 0}
              tip={(d) =>
                `${dateLabel(d.day)}: ${t("visitorsN", { count: d.visitors ?? 0 })}, ${t("signedInN", { count: d.signed_in ?? 0 })}, ${t("newN", { count: d.new_accounts ?? 0 })}`
              }
              dateLabel={dateLabel}
            />

            <section className="card flex flex-col gap-3">
              <h3 className="text-xl font-bold">{t("whoSignedIn")}</h3>
              <ul className="flex flex-col gap-2">
                {site.accounts.map((a) => (
                  <li key={a.id} className="flex min-h-14 items-center gap-3">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-lg font-semibold">{a.name ?? t("noName")}</span>
                      <span className="truncate text-sm text-muted">{a.families ?? t("noFamily")}</span>
                      <span className="text-sm text-muted">
                        {lastSeen(a.last_at)} · {t("joined", { date: dateLabel(dayOf(a.created_at)) + "." + dayOf(a.created_at).slice(0, 4) })}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm text-muted">
                      <span className="block text-lg font-bold text-ink">{a.days_30}</span>
                      {t("daysShort")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card flex flex-col gap-3">
              <h3 className="text-xl font-bold">{t("familiesList")}</h3>
              <ul className="flex flex-col gap-2">
                {site.families.map((f) => (
                  <li key={f.id} className="flex min-h-14 flex-col justify-center">
                    <span className="truncate text-lg font-semibold">{f.name}</span>
                    <span className="text-sm text-muted">
                      {t("familyLine", { members: f.members, people: f.people, active: f.active_7 })} · {lastSeen(f.last_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <ListCard
              title={t("whereOnSite")}
              rows={site.areas.map((a) => ({ label: t(`area.${AREAS.includes(a.area) ? a.area : "other"}`), value: a.visitors }))}
              unit={(n) => t("visitorsN", { count: n })}
            />
            <ListCard
              title={t("devices")}
              rows={site.devices.map((d) => ({ label: t(`device.${DEVICES.includes(d.device) ? d.device : "unknown"}`), value: d.visitors }))}
              unit={(n) => t("visitorsN", { count: n })}
            />
            {site.sources.length > 0 && (
              <ListCard
                title={t("sources")}
                rows={site.sources.map((s) => ({ label: s.source, value: s.visitors }))}
                unit={(n) => t("visitorsN", { count: n })}
              />
            )}

            <section className="card flex flex-col gap-3">
              <h3 className="text-xl font-bold">{t("space")}</h3>
              <Meter label={t("photosVoice")} used={site.totals.storage_bytes} limit={1024 * 1024 * 1024} mb={mb} />
              <Meter label={t("database")} used={site.totals.database_bytes} limit={500 * 1024 * 1024} mb={mb} />
              <p className="text-sm text-muted">{t("spaceHint")}</p>
            </section>
          </>
        )}
      </InnerPage>
    </>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className="card flex flex-col gap-1 p-4">
      <span className="text-4xl font-bold text-leaf">{value}</span>
      <span className="text-base leading-tight text-muted">{label}</span>
    </div>
  );
}

/** Last 30 days as thin bars; tap or hover a bar for its numbers. */
function BarChart({
  title,
  days,
  value,
  tip,
  dateLabel,
}: {
  title: string;
  days: Day[];
  value: (d: Day) => number;
  tip: (d: Day) => string;
  dateLabel: (day: string) => string;
}) {
  const max = Math.max(1, ...days.map(value));
  return (
    <section className="card flex flex-col gap-2">
      <h3 className="text-xl font-bold">{title}</h3>
      <div className="relative">
        <span className="absolute top-0 left-0 text-xs text-muted">{max}</span>
        <ul className="flex h-36 items-end gap-[2px] border-b border-sand pt-5" aria-label={title}>
          {days.map((d) => {
            const v = value(d);
            return (
              <li key={d.day} className="group flex h-full flex-1 items-end" title={tip(d)} aria-label={tip(d)}>
                <span
                  className="block w-full rounded-t-[4px] bg-leaf group-hover:bg-leaf-dark"
                  style={{ height: v ? `${Math.max(4, (v / max) * 100)}%` : 0 }}
                />
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex justify-between text-xs text-muted">
        <span>{dateLabel(days[0]?.day ?? "")}</span>
        <span>{dateLabel(days[days.length - 1]?.day ?? "")}</span>
      </div>
    </section>
  );
}

function ListCard({ title, rows, unit }: { title: string; rows: { label: string; value: number }[]; unit: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="card flex flex-col gap-3">
      <h3 className="text-xl font-bold">{title}</h3>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.label} className="flex flex-col gap-1">
            <span className="flex justify-between gap-3 text-base">
              <span className="truncate font-semibold">{r.label}</span>
              <span className="shrink-0 text-muted">{unit(r.value)}</span>
            </span>
            <span className="h-2 rounded-full bg-sand">
              <span className="block h-2 rounded-full bg-leaf" style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Meter({ label, used, limit, mb }: { label: string; used: number; limit: number; mb: (b: number) => string }) {
  const pct = Math.min(100, (used / limit) * 100);
  return (
    <div className="flex flex-col gap-1">
      <span className="flex justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="text-muted">
          {mb(used)} / {mb(limit)}
        </span>
      </span>
      <span className="h-3 rounded-full bg-sand">
        <span className={`block h-3 rounded-full ${pct > 80 ? "bg-clay" : "bg-leaf"}`} style={{ width: `${Math.max(pct, 1)}%` }} />
      </span>
    </div>
  );
}
