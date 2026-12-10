import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader, Page, SignOutButton } from "@/components/app-header";
import { requireUser } from "@/lib/auth";
import { InstallCard } from "@/components/install-card";
import { PushCard } from "@/components/push-card";
import { SaveFamilyForOffline } from "@/components/service-worker";
import { upcomingDays } from "@/lib/reminders";
import type { CapsuleMeta } from "@/lib/capsules";
import { daysBetween, shortTime } from "@/lib/events";
import { LIFE_ICON, nameList, type LifeKind } from "@/lib/history";
import { signKeys, thumbKey } from "@/lib/moments-data";
import { dayTitle, today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { displayName, type Person } from "@/lib/tree/person";
import { InviteCard } from "./invite-card";

type Member = {
  user_id: string;
  role: "owner" | "admin" | "member";
  person_id: string | null;
  profiles: { display_name: string | null } | null;
};

export default async function FamilyPage({ params }: PageProps<"/f/[familyId]">) {
  const { familyId } = await params;
  const supabase = await createClient();

  // All at once. RLS returns nothing unless the user is a member, so a stranger gets a 404.
  const today = todayIn();
  const [
    user,
    { data: family },
    { data: membersRaw },
    { data: token },
    { data: peopleRaw },
    { count: momentCount },
    { data: openRaw },
    { data: onThisDayRaw },
    { data: nextEvent },
    { data: capsulesRaw },
    { data: siteOwner },
  ] = await Promise.all([
    requireUser(`/f/${familyId}`),
    supabase.from("families").select("id, name").eq("id", familyId).maybeSingle(),
    supabase
      .from("family_members")
      .select("user_id, role, person_id, profiles(display_name)")
      .eq("family_id", familyId)
      .order("joined_at"),
    supabase.rpc("get_or_create_invite", { fid: familyId }),
    supabase
      .from("persons")
      .select("id, first_name, last_name, is_deceased, birth_date, birth_date_precision, death_date, death_date_precision")
      .eq("family_id", familyId),
    supabase.from("moments").select("id", { count: "exact", head: true }).eq("family_id", familyId),
    // Questions nobody has answered yet.
    supabase
      .from("questions")
      .select("person_id, answers(id)")
      .eq("family_id", familyId)
      .is("skipped_at", null)
      .is("answers", null),
    supabase.rpc("on_this_day", { fid: familyId }),
    supabase
      .from("events")
      .select("id, title, starts_on, starts_at, place, event_rsvps(user_id, answer)")
      .eq("family_id", familyId)
      .gte("starts_on", today)
      .order("starts_on")
      .order("starts_at", { nullsFirst: true })
      .limit(1)
      .maybeSingle(),
    supabase.rpc("family_capsules", { fid: familyId }),
    supabase.rpc("is_site_owner"),
  ]);
  if (!family) notFound();
  const members = (membersRaw ?? []) as unknown as Member[];
  const me = members.find((m) => m.user_id === user.id);
  const isAdmin = me?.role === "owner" || me?.role === "admin";
  const people = (peopleRaw ?? []) as Person[];
  const peopleCount = people.length;
  const deceasedCount = people.filter((p) => p.is_deceased).length;
  const upcoming = upcomingDays(people, 30).slice(0, 8);
  const openQuestions = (openRaw ?? []) as { person_id: string }[];
  const forMe = me?.person_id ? openQuestions.filter((q) => q.person_id === me.person_id).length : 0;
  const waitingPeople = new Set(openQuestions.map((q) => q.person_id).filter((id) => id !== me?.person_id)).size;
  const locale = await getLocale();

  // On this day: moments and life events from today's date in earlier years.
  const otd = (onThisDayRaw ?? { moments: [], life_events: [] }) as {
    moments: { id: string; happened_on: string; title: string | null; people: number; photos: number; photo_key: string | null }[];
    life_events: { id: string; kind: LifeKind; happened_on: string; title: string | null; people: string[] }[];
  };
  const otdThumbs = await signKeys(otd.moments.slice(0, 3).flatMap((m) => (m.photo_key ? [thumbKey(m.photo_key)] : [])));
  const yearsAgo = (day: string) => Number(today.slice(0, 4)) - Number(day.slice(0, 4));
  const firstNames = new Map(people.map((p) => [p.id, p.first_name]));
  const capsules = (capsulesRaw ?? []) as CapsuleMeta[];
  const openedForMe = capsules.filter(
    (c) => c.is_open && c.can_open && c.created_by !== user.id && daysBetween(c.opens_on, today) <= 30,
  );
  const sealedCount = capsules.filter((c) => !c.is_open).length;
  const ev = nextEvent as
    | { id: string; title: string; starts_on: string; starts_at: string | null; place: string | null; event_rsvps: { user_id: string; answer: string }[] }
    | null;
  const evDays = ev ? daysBetween(today, ev.starts_on) : 0;
  const evMine = ev?.event_rsvps.find((r) => r.user_id === user.id)?.answer;
  const dayMonth = (date: string) =>
    new Intl.DateTimeFormat(locale === "uz" ? "uz-Latn" : locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(
      new Date(`${date}T00:00:00Z`),
    );

  const t = await getTranslations("family");
  const th = await getTranslations("home");
  const tt = await getTranslations("tree");
  const tm = await getTranslations("moments");
  const tu = await getTranslations("upcoming");
  const tmem = await getTranslations("memorial");
  const ta = await getTranslations("ask");
  const toh = await getTranslations("onThisDay");
  const tev = await getTranslations("events");
  const thi = await getTranslations("history");
  const tc = await getTranslations("capsules");
  const tst = await getTranslations("stats");

  return (
    <>
      <AppHeader />
      <Page>
        <h1 className="pt-2 text-3xl font-bold leading-tight">{family.name}</h1>

        {openedForMe.map((c) => (
          <Link key={c.id} href={`/f/${family.id}/capsules/${c.id}`} className="card flex items-center gap-4 bg-clay text-white ring-clay">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white/15 text-4xl" aria-hidden>
              💌
            </span>
            <span className="flex flex-1 flex-col">
              <span className="text-xl font-bold">{tc("openedForYou")}</span>
              <span className="text-white/90">{tc("fromName", { name: c.author_name ?? "…" })}</span>
            </span>
            <span aria-hidden className="text-2xl">→</span>
          </Link>
        ))}

        <Link
          href={`/f/${family.id}/tree`}
          className="card flex items-center gap-4 bg-leaf text-white ring-leaf hover:bg-leaf-dark"
        >
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white/15 text-4xl" aria-hidden>
            🌳
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-xl font-bold">{tt("open")}</span>
            <span className="text-white/80">{tt("peopleCount", { count: peopleCount })}</span>
          </span>
          <span aria-hidden className="text-2xl">→</span>
        </Link>

        {(otd.moments.length > 0 || otd.life_events.length > 0) && (
          <section className="card flex flex-col gap-3 bg-[#fff6e8] ring-[#f1dfc4]">
            <h2 className="text-xl font-bold">📸 {toh("title")}</h2>
            <ul className="flex flex-col gap-2">
              {otd.moments.slice(0, 3).map((m) => {
                const thumb = m.photo_key ? otdThumbs.get(thumbKey(m.photo_key)) : undefined;
                return (
                  <li key={m.id}>
                    <Link href={`/f/${family.id}/moments/${m.happened_on}`} className="flex min-h-16 items-center gap-3 rounded-2xl bg-white p-2 ring-1 ring-sand">
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumb} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-cream text-3xl" aria-hidden>📅</span>
                      )}
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm font-bold text-clay">{toh("yearsAgo", { count: yearsAgo(m.happened_on) })}</span>
                        <span className="truncate text-lg font-semibold">
                          {m.title || (m.people > 1 ? toh("together", { count: m.people }) : toh("photos", { count: m.photos }))}
                        </span>
                        {m.title && m.people > 1 && <span className="text-sm text-muted">{toh("together", { count: m.people })}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
              {otd.life_events.slice(0, 3).map((e) => (
                <li key={e.id}>
                  <Link href={`/f/${family.id}/history#y${e.happened_on.slice(0, 4)}`} className="flex min-h-16 items-center gap-3 rounded-2xl bg-white p-2 ring-1 ring-sand">
                    <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-cream text-3xl" aria-hidden>{LIFE_ICON[e.kind]}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-bold text-clay">{toh("yearsAgo", { count: yearsAgo(e.happened_on) })}</span>
                      <span className="truncate text-lg font-semibold">{e.title || thi(`kind.${e.kind}`)}</span>
                      {e.people.length > 0 && (
                        <span className="truncate text-sm text-muted">{nameList(e.people.map((id) => firstNames.get(id) ?? "…"), locale)}</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {ev ? (
          <Link href={`/f/${family.id}/events/${ev.id}`} className="card flex items-center gap-4 hover:ring-leaf">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-leaf-soft text-4xl" aria-hidden>
              🎉
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`text-sm font-bold ${evDays <= 1 ? "text-clay" : "text-leaf"}`}>
                {evDays === 0 ? tev("today") : evDays === 1 ? tev("tomorrow") : tev("inDays", { count: evDays })}
              </span>
              <span className="truncate text-xl font-bold">{ev.title}</span>
              <span className="text-sm text-muted">
                {dayTitle(ev.starts_on, locale)}
                {shortTime(ev.starts_at) && ` · ${shortTime(ev.starts_at)}`}
              </span>
              {!evMine && <span className="text-sm font-semibold text-clay">{tev("answerPlease")}</span>}
            </span>
            <span aria-hidden className="text-2xl text-leaf">→</span>
          </Link>
        ) : (
          <Link href={`/f/${family.id}/events`} className="card flex items-center gap-4 hover:ring-leaf">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-leaf-soft text-4xl" aria-hidden>
              🎉
            </span>
            <span className="flex flex-1 flex-col">
              <span className="text-xl font-bold">{tev("plan")}</span>
              <span className="text-muted">{tev("homeText")}</span>
            </span>
            <span aria-hidden className="text-2xl text-leaf">→</span>
          </Link>
        )}

        <Link
          href={`/f/${family.id}/ask`}
          className={`card flex items-center gap-4 ${forMe ? "bg-clay text-white ring-clay" : "hover:ring-leaf"}`}
        >
          <span
            className={`grid size-16 shrink-0 place-items-center rounded-2xl text-4xl ${forMe ? "bg-white/15" : "bg-leaf-soft"}`}
            aria-hidden
          >
            🎙️
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-xl font-bold">{ta("title")}</span>
            <span className={forMe ? "text-white/90" : "text-muted"}>
              {forMe ? ta("homeForMe") : waitingPeople ? ta("homeWaiting", { count: waitingPeople }) : ta("homeText")}
            </span>
          </span>
          <span aria-hidden className={`text-2xl ${forMe ? "" : "text-leaf"}`}>→</span>
        </Link>

        <section className="card flex flex-col gap-3">
          <h2 className="text-xl font-bold">{tu("title")}</h2>
          {upcoming.length === 0 && <p className="text-muted">{tu("empty")}</p>}
          <ul className="flex flex-col gap-1">
            {upcoming.map((u) => (
              <li key={`${u.kind}-${u.person.id}`}>
                <Link
                  href={`/f/${family.id}/p/${u.person.id}`}
                  className={`flex min-h-16 items-center gap-3 rounded-2xl px-2 py-2 hover:bg-cream ${u.days === 0 ? "bg-leaf-soft" : ""}`}
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-cream text-2xl" aria-hidden>
                    {u.kind === "birthday" ? "🎂" : "🕯️"}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-lg font-semibold">{displayName(u.person)}</span>
                    <span className="text-sm text-muted">
                      {u.kind === "birthday"
                        ? u.years
                          ? tu("turns", { years: u.years })
                          : tu("birthday")
                        : u.years
                          ? tu("yearsSince", { years: u.years })
                          : tu("remembrance")}
                      {" · "}
                      {dayMonth(u.date)}
                    </span>
                  </span>
                  <span className={`shrink-0 text-right text-sm font-bold ${u.days <= 1 ? "text-leaf" : "text-muted"}`}>
                    {u.days === 0 ? tu("today") : u.days === 1 ? tu("tomorrow") : tu("inDays", { count: u.days })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <InstallCard />
        <PushCard />

        <Link href={`/f/${family.id}/moments`} className="card flex items-center gap-4 hover:ring-leaf">
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-leaf-soft text-4xl" aria-hidden>
            📅
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-xl font-bold">{tm("openCard")}</span>
            <span className="text-muted">{momentCount ? tm("count", { count: momentCount }) : tm("openCardText")}</span>
          </span>
          <span aria-hidden className="text-2xl text-leaf">→</span>
        </Link>

        <div className="grid grid-cols-2 gap-3">
          <Link href={`/f/${family.id}/history`} className="card flex flex-col items-start gap-1 p-4 hover:ring-leaf">
            <span className="text-4xl" aria-hidden>📜</span>
            <span className="text-lg leading-tight font-bold">{thi("title")}</span>
            <span className="text-sm text-muted">{thi("homeText")}</span>
          </Link>
          <Link href={`/f/${family.id}/capsules`} className="card flex flex-col items-start gap-1 p-4 hover:ring-leaf">
            <span className="text-4xl" aria-hidden>💌</span>
            <span className="text-lg leading-tight font-bold">{tc("title")}</span>
            <span className="text-sm text-muted">{sealedCount ? tc("sealedCount", { count: sealedCount }) : tc("homeText")}</span>
          </Link>
        </div>

        {deceasedCount > 0 && (
          <Link href={`/f/${family.id}/memorial`} className="card flex items-center gap-4 hover:ring-leaf">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-sand text-4xl" aria-hidden>
              🕯️
            </span>
            <span className="flex flex-1 flex-col">
              <span className="text-xl font-bold">{tmem("cardTitle")}</span>
              <span className="text-muted">{tmem("cardText", { count: deceasedCount })}</span>
            </span>
            <span aria-hidden className="text-2xl text-leaf">→</span>
          </Link>
        )}

        {me && !me.person_id && (
          <Link href={`/f/${family.id}/me`} className="card flex items-center gap-3 bg-leaf-soft ring-leaf/20">
            <span className="text-3xl" aria-hidden>👋</span>
            <span className="flex flex-1 flex-col">
              <span className="text-lg font-bold">{tt("whoAreYou")}</span>
              <span className="text-muted">{tt("whoAreYouText")}</span>
            </span>
          </Link>
        )}

        {(isAdmin || siteOwner === true) && (
          <Link href={`/f/${family.id}/stats`} className="card flex items-center gap-4 hover:ring-leaf">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-leaf-soft text-4xl" aria-hidden>
              📊
            </span>
            <span className="flex flex-1 flex-col">
              <span className="text-xl font-bold">{tst("open")}</span>
              <span className="text-muted">{tst("openText")}</span>
            </span>
            <span aria-hidden className="text-2xl text-leaf">→</span>
          </Link>
        )}

        {token && <InviteCard token={token as string} familyId={family.id} familyName={family.name} canReset={isAdmin} />}

        <section className="card">
          <h2 className="mb-3 text-lg font-bold">{t("members", { count: members.length })}</h2>
          <ul className="flex flex-col gap-3">
            {members.map((m) => {
              const name = m.profiles?.display_name ?? "…";
              return (
                <li key={m.user_id} className="flex items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-leaf-soft text-lg font-bold text-leaf">
                    {name.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex-1 text-lg">
                    {name}
                    {m.user_id === user.id && <span className="text-muted"> ({t("you")})</span>}
                  </span>
                  {m.role !== "member" && (
                    <span className="rounded-full bg-sand px-3 py-1 text-xs font-semibold text-muted">
                      {m.role === "owner" ? t("owner") : t("admin")}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <Link href="/families/new" className="btn-ghost">+ {th("create")}</Link>
        <SaveFamilyForOffline familyId={family.id} />
        <SignOutButton />
      </Page>
    </>
  );
}
