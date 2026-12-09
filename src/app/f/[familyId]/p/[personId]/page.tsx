import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SubmitButton } from "@/components/submit-button";
import { nextOccurrence, todayInTashkent } from "@/lib/reminders";
import { createClient } from "@/lib/supabase/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { age, birthOrderKey, displayName, formatDate, initials, lifeYears, type Person } from "@/lib/tree/person";
import { answered, openQuestions, QUESTION_COLUMNS, voiceUrls, type QuestionWithAnswer } from "@/lib/ask-data";
import { questionText } from "@/lib/ask";
import { ClaimButton } from "../../claim-button";
import { StoryList } from "../../ask/story-list";
import { addMemory } from "./memory-actions";
import { MemoryDelete } from "./memory-delete";

type Memory = { id: string; body: string; author: string | null; created_at: string };

export default async function PersonPage({ params, searchParams }: PageProps<"/f/[familyId]/p/[personId]">) {
  const { familyId, personId } = await params;
  const answeredNow = (await searchParams).answered === "1";
  const supabase = await createClient();
  const [data, { data: questionRows }] = await Promise.all([
    loadFamilyTree(familyId, `/f/${familyId}/p/${personId}`),
    supabase
      .from("questions")
      .select(QUESTION_COLUMNS)
      .eq("family_id", familyId)
      .eq("person_id", personId)
      .is("skipped_at", null)
      .order("created_at", { ascending: false }),
  ]);
  const questions = (questionRows ?? []) as unknown as QuestionWithAnswer[];
  const stories = answered(questions);
  const waiting = openQuestions(questions);
  const person = data.byId.get(personId);
  if (!person) notFound();

  const t = await getTranslations("person");
  const tm = await getTranslations("memorial");
  const tr = await getTranslations("relation");
  const ta = await getTranslations("ask");
  const bank = await getTranslations("askBank");
  const locale = await getLocale();
  const g = data.graph;

  const byBirth = (ids: string[]) =>
    ids
      .map((id) => data.byId.get(id)!)
      .filter(Boolean)
      .sort((a, b) => birthOrderKey(a).localeCompare(birthOrderKey(b)));

  const groups: { key: "parent" | "spouse" | "child" | "sibling"; people: Person[] }[] = [
    { key: "parent", people: byBirth(g.parents(personId)) },
    { key: "spouse", people: byBirth(g.spouses(personId)) },
    { key: "child", people: byBirth(g.children(personId)) },
    { key: "sibling", people: byBirth(g.siblings(personId)) },
  ];
  const relativeIds = groups.flatMap((x) => x.people.map((p) => p.id));
  const [full, thumbs, voices, { data: memoryRows }] = await Promise.all([
    photoUrls(data, "full", [personId]),
    photoUrls(data, "thumb", relativeIds),
    voiceUrls(stories),
    person.is_deceased
      ? supabase
          .from("memories")
          .select("id, body, author, created_at")
          .eq("person_id", personId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as Memory[] }),
  ]);
  const memories = (memoryRows ?? []) as Memory[];
  const authorName = (id: string | null) => data.members.find((m) => m.user_id === id)?.display_name ?? "…";
  const memberName = (id: string | null) => data.members.find((m) => m.user_id === id)?.display_name ?? null;
  const personUser = (pid: string) => data.members.find((m) => m.person_id === pid)?.user_id ?? null;

  // "Birthday in 5 days" / "Remembered every year on 12 March"
  const today = todayInTashkent();
  const yearly = person.is_deceased
    ? person.death_date_precision === "day" ? person.death_date : null
    : person.birth_date_precision === "day" ? person.birth_date : null;
  const next = yearly ? nextOccurrence(yearly, today) : null;
  const dayMonth = (date: string) =>
    new Intl.DateTimeFormat(locale === "uz" ? "uz-Latn" : locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(
      new Date(`${date}T00:00:00Z`),
    );
  const photo = full.get(personId);

  const linkedMember = data.members.find((m) => m.person_id === personId);
  const isMe = data.me.person_id === personId;
  const canClaim = !data.me.person_id && !linkedMember;

  const born = formatDate(person.birth_date, person.birth_date_precision, locale);
  const died = person.is_deceased ? formatDate(person.death_date, person.death_date_precision, locale) : null;
  const years = age(person);
  const name = displayName(person);

  const facts: [string, string][] = [];
  if (born) facts.push([t("born"), person.birth_place ? `${born}, ${person.birth_place}` : born]);
  else if (person.birth_place) facts.push([t("birthPlace"), person.birth_place]);
  if (died) facts.push([t("died"), died]);
  if (person.burial_place) facts.push([t("burialPlace"), person.burial_place]);
  if (person.occupation) facts.push([t("occupation"), person.occupation]);
  if (years !== null) facts.push([person.is_deceased ? t("ageAtDeath") : t("age"), String(years)]);

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`/f/${familyId}/tree?focus=${personId}`}
          className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
        >
          <span aria-hidden className="text-2xl">←</span> {t("backToTree")}
        </Link>
        <span className="flex-1" />
        <Link
          href={`/f/${familyId}/p/${personId}/edit`}
          className="min-h-11 rounded-full bg-white px-5 leading-11 font-semibold text-leaf ring-1 ring-sand"
        >
          {t("edit")}
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <section className="flex flex-col items-center gap-3 text-center">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo}
              alt={name}
              className={`max-h-80 w-auto max-w-full rounded-3xl object-cover shadow-md ${person.is_deceased ? "grayscale-[40%]" : ""}`}
            />
          ) : (
            <div className="grid size-32 place-items-center rounded-full bg-leaf-soft text-5xl font-bold text-leaf">
              {initials(person)}
            </div>
          )}
          <div>
            <h1 className="text-3xl leading-tight font-bold">{name}</h1>
            {person.patronymic && <p className="text-lg text-muted">{person.patronymic}</p>}
            {person.nickname && <p className="text-lg text-muted">“{person.nickname}”</p>}
            {lifeYears(person) && <p className="mt-1 text-lg text-muted tabular-nums">{lifeYears(person)}</p>}
          </div>
          {person.is_deceased && (
            <p className="rounded-full bg-sand px-4 py-1.5 text-sm font-semibold text-muted">{t("inMemory")}</p>
          )}
          {next && !person.is_deceased && next.days <= 30 && (
            <p className="rounded-full bg-leaf-soft px-4 py-1.5 text-sm font-semibold text-leaf">
              🎂 {next.days === 0 ? tm("birthdayToday") : tm("birthdayIn", { count: next.days })}
            </p>
          )}
          {isMe && <p className="rounded-full bg-leaf px-4 py-1.5 text-sm font-bold text-white">{t("thisIsYou")}</p>}
          {linkedMember && !isMe && (
            <p className="rounded-full bg-leaf-soft px-4 py-1.5 text-sm font-semibold text-leaf">
              {t("inApp", { name: linkedMember.display_name ?? name })}
            </p>
          )}
        </section>

        {facts.length > 0 && (
          <section className="card">
            <dl className="flex flex-col gap-3">
              {facts.map(([k, v]) => (
                <div key={k} className="flex flex-col">
                  <dt className="text-sm font-medium text-muted">{k}</dt>
                  <dd className="text-lg">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {person.bio && (
          <section className="card">
            <h2 className="mb-2 text-lg font-bold">{t("about")}</h2>
            <p className="text-lg leading-relaxed whitespace-pre-line">{person.bio}</p>
          </section>
        )}

        {(stories.length > 0 || waiting.length > 0 || !person.is_deceased) && (
          <section id="story" className="card flex scroll-mt-20 flex-col gap-4">
            <div className="flex items-start gap-3">
              <span className="text-3xl" aria-hidden>🎙️</span>
              <div className="flex flex-col">
                <h2 className="text-xl font-bold">{ta("storyTitle")}</h2>
                <p className="text-muted">
                  {stories.length ? ta("storyCount", { count: stories.length }) : ta("storyEmpty", { name: person.first_name })}
                </p>
              </div>
            </div>
            {answeredNow && (
              <p role="status" className="rounded-2xl bg-leaf-soft px-4 py-3 text-lg font-medium text-leaf">
                ✅ {ta("savedThanks")}
              </p>
            )}
            {waiting.slice(0, 3).map((q) => (
              <Link
                key={q.id}
                href={`/f/${familyId}/ask/${q.id}`}
                className="flex flex-col gap-2 rounded-2xl bg-leaf-soft p-4 ring-1 ring-leaf/20 hover:ring-leaf"
              >
                <span className="text-sm font-semibold text-leaf">
                  {q.asked_by ? ta("askedBy", { name: memberName(q.asked_by) ?? "…" }) : ta("thisWeek")}
                </span>
                <span className="text-lg leading-snug font-bold">{questionText(q, bank)}</span>
                <span className="font-semibold text-leaf">🎙️ {isMe ? ta("answerNow") : ta("answerTogether")} →</span>
              </Link>
            ))}
            {stories.length > 0 && (
              <StoryList
                familyId={familyId}
                items={stories}
                urls={voices}
                memberName={memberName}
                personUser={personUser}
                me={{ userId: data.user.id, isAdmin: data.isAdmin }}
              />
            )}
            {!person.is_deceased && !isMe && (
              <Link href={`/f/${familyId}/ask?person=${personId}#ask`} className="btn-secondary">
                {ta("askPerson", { name: person.first_name })}
              </Link>
            )}
          </section>
        )}

        {person.is_deceased && (
          <section className="card flex flex-col gap-4 bg-sand/40">
            <div className="flex items-start gap-3">
              <span className="text-3xl" aria-hidden>🕯️</span>
              <div className="flex flex-col">
                <h2 className="text-xl font-bold">{tm("memoriesTitle")}</h2>
                {yearly && next && (
                  <p className="text-muted">
                    {next.days === 0 ? tm("rememberToday") : tm("rememberedOn", { date: dayMonth(yearly) })}
                  </p>
                )}
              </div>
            </div>

            {memories.length === 0 && <p className="text-lg">{tm("memoriesEmpty", { name: person.first_name })}</p>}
            <ul className="flex flex-col gap-3">
              {memories.map((m) => (
                <li key={m.id} className="rounded-2xl bg-white p-4 ring-1 ring-sand">
                  <p className="text-lg leading-relaxed whitespace-pre-line">{m.body}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-sm text-muted">
                    <span>
                      {authorName(m.author)} · {formatDate(m.created_at.slice(0, 10), "day", locale)}
                    </span>
                    {(m.author === data.user.id || data.isAdmin) && (
                      <MemoryDelete familyId={familyId} personId={personId} memoryId={m.id} />
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <form action={addMemory.bind(null, familyId, personId)} className="flex flex-col gap-3">
              <label htmlFor="memory" className="text-lg font-semibold">
                {tm("addLabel", { name: person.first_name })}
              </label>
              <textarea
                id="memory"
                name="body"
                required
                maxLength={2000}
                rows={4}
                placeholder={tm("placeholder")}
                className="field py-3"
              />
              <SubmitButton>{tm("save")}</SubmitButton>
            </form>
          </section>
        )}

        {!facts.length && !person.bio && (
          <Link
            href={`/f/${familyId}/p/${personId}/edit`}
            className="rounded-3xl border-2 border-dashed border-sand p-5 text-center text-muted hover:border-leaf"
          >
            {t("emptyCard", { name: person.first_name })}
          </Link>
        )}

        <section className="card flex flex-col gap-4">
          <h2 className="text-lg font-bold">{t("relatives")}</h2>
          {groups.every((x) => !x.people.length) && <p className="text-muted">{t("noRelatives")}</p>}
          {groups
            .filter((x) => x.people.length)
            .map((x) => (
              <div key={x.key} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-muted">{tr(`${x.key}Plural`)}</h3>
                <ul className="flex flex-col gap-2">
                  {x.people.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/f/${familyId}/p/${p.id}`}
                        className="flex min-h-14 items-center gap-3 rounded-2xl px-2 py-1 hover:bg-cream"
                      >
                        <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-leaf-soft font-bold text-leaf">
                          {thumbs.get(p.id) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumbs.get(p.id)} alt="" className="size-full object-cover" />
                          ) : (
                            initials(p)
                          )}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-lg font-semibold">{displayName(p)}</span>
                          <span className="text-sm text-muted">
                            {tr(`${x.key}.${p.gender ?? "unknown"}`)}
                            {lifeYears(p) && ` · ${lifeYears(p)}`}
                          </span>
                        </span>
                        <span aria-hidden className="text-muted">›</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          <Link href={`/f/${familyId}/p/${personId}/add`} className="btn-primary">
            + {t("addRelative")}
          </Link>
        </section>

        {canClaim && (
          <section className="card flex flex-col gap-3 bg-leaf-soft">
            <p className="text-lg">{t("isThisYou", { name: person.first_name })}</p>
            <ClaimButton familyId={familyId} personId={personId} label={t("yesThisIsMe")} />
          </section>
        )}

        <Link href={`/f/${familyId}/tree?root=${personId}`} className="btn-ghost">
          {t("treeFromHere", { name: person.first_name })}
        </Link>
      </main>
    </div>
  );
}
