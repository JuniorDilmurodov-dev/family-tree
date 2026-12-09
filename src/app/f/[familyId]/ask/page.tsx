import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SubmitButton } from "@/components/submit-button";
import { questionText } from "@/lib/ask";
import { answered, isElder, openQuestions, QUESTION_COLUMNS, voiceUrls, type QuestionWithAnswer } from "@/lib/ask-data";
import { createClient } from "@/lib/supabase/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { displayName, initials } from "@/lib/tree/person";
import { askQuestion } from "./actions";
import { StoryList } from "./story-list";
import { TwoTapDelete } from "./two-tap-delete";

/** Ask Grandpa: questions waiting for an answer, latest stories, and asking your own. */
export default async function AskPage({ params, searchParams }: PageProps<"/f/[familyId]/ask">) {
  const { familyId } = await params;
  const sp = await searchParams;
  const askFor = typeof sp.person === "string" ? sp.person : null;
  const askedFor = typeof sp.asked === "string" ? sp.asked : null;
  const supabase = await createClient();

  // Make this week's questions first (the hourly job does it too), then load everything at once.
  await supabase.rpc("ensure_weekly_questions", { fid: familyId });
  const [data, { data: rows }] = await Promise.all([
    loadFamilyTree(familyId, `/f/${familyId}/ask`),
    supabase
      .from("questions")
      .select(QUESTION_COLUMNS)
      .eq("family_id", familyId)
      .is("skipped_at", null)
      .order("created_at", { ascending: false })
      .limit(300),
  ]);
  const questions = (rows ?? []) as unknown as QuestionWithAnswer[];

  const t = await getTranslations("ask");
  const tc = await getTranslations("common");
  const bank = await getTranslations("askBank");

  const open = openQuestions(questions).filter((q) => data.byId.has(q.person_id));
  const mine = open.filter((q) => q.person_id === data.me.person_id);
  const others = open.filter((q) => q.person_id !== data.me.person_id);
  const stories = answered(questions).slice(0, 20);

  const elders = data.people.filter((p) => isElder(p, data.graph));
  // Anyone alive can be asked; older relatives first.
  const askable = data.people
    .filter((p) => !p.is_deceased && p.id !== data.me.person_id)
    .sort(
      (a, b) =>
        Number(elders.includes(b)) - Number(elders.includes(a)) ||
        (a.birth_date ?? "9999").localeCompare(b.birth_date ?? "9999"),
    );

  const shownPeople = [...new Set([...open, ...stories].map((q) => q.person_id))];
  const [thumbs, urls] = await Promise.all([photoUrls(data, "thumb", shownPeople), voiceUrls(stories)]);

  const memberName = (id: string | null) => data.members.find((m) => m.user_id === id)?.display_name ?? null;
  const personUser = (pid: string) => data.members.find((m) => m.person_id === pid)?.user_id ?? null;
  const label = (pid: string) => {
    const p = data.byId.get(pid);
    return p ? { name: displayName(p), thumb: thumbs.get(pid) ?? null, initials: initials(p) } : null;
  };
  const askedName = askedFor && data.byId.get(askedFor)?.first_name;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`/f/${familyId}`}
          className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
        >
          <span aria-hidden className="text-2xl">←</span> {tc("back")}
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="text-center">
          <p className="text-5xl" aria-hidden>🎙️</p>
          <h1 className="mt-2 text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("intro")}</p>
        </div>

        {askedName && (
          <p role="status" className="rounded-2xl bg-leaf-soft px-4 py-3 text-lg font-medium text-leaf">
            ✅ {t("askedDone", { name: askedName })}
          </p>
        )}

        {mine.map((q) => (
          <Link
            key={q.id}
            href={`/f/${familyId}/ask/${q.id}`}
            className="card flex flex-col gap-3 bg-leaf text-white ring-leaf hover:bg-leaf-dark"
          >
            <span className="text-sm font-semibold tracking-wide text-white/80 uppercase">
              {q.asked_by ? t("askedYou", { name: memberName(q.asked_by) ?? "…" }) : t("forYouThisWeek")}
            </span>
            <span className="text-2xl leading-snug font-bold">{questionText(q, bank)}</span>
            <span className="mt-1 inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white text-lg font-bold text-leaf">
              🎙️ {t("answerNow")}
            </span>
          </Link>
        ))}

        <section className="card flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t("waitingTitle")}</h2>
          {others.length === 0 && (
            <p className="text-muted">{elders.length ? t("waitingEmpty") : t("noElders")}</p>
          )}
          <ul className="flex flex-col gap-2">
            {others.map((q) => {
              const p = data.byId.get(q.person_id)!;
              return (
                <li key={q.id} className="flex flex-col gap-1">
                  <Link
                    href={`/f/${familyId}/ask/${q.id}`}
                    className="flex min-h-16 items-center gap-3 rounded-2xl px-2 py-2 hover:bg-cream"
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
                      <span className="text-sm font-semibold text-muted">
                        {displayName(p)}
                        {q.asked_by && ` · ${t("askedBy", { name: memberName(q.asked_by) ?? "…" })}`}
                      </span>
                      <span className="text-lg leading-snug font-semibold">{questionText(q, bank)}</span>
                    </span>
                    <span aria-hidden className="text-2xl text-leaf">›</span>
                  </Link>
                  {q.asked_by && (q.asked_by === data.user.id || data.isAdmin) && (
                    <span className="self-end">
                      <TwoTapDelete kind="question" familyId={familyId} id={q.id} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {others.length > 0 && <p className="text-muted">{t("waitingHint")}</p>}
        </section>

        {askable.length > 0 && (
          <section id="ask" className="card flex scroll-mt-20 flex-col gap-3">
            <h2 className="text-xl font-bold">{t("askTitle")}</h2>
            <p className="text-muted">{t("askText")}</p>
            <form action={askQuestion.bind(null, familyId)} className="flex flex-col gap-3">
              {askable.length === 1 ? (
                <input type="hidden" name="person" value={askable[0].id} />
              ) : (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">{t("askWho")}</span>
                  <select
                    name="person"
                    required
                    defaultValue={askFor && askable.some((p) => p.id === askFor) ? askFor : askable[0].id}
                    className="field"
                  >
                    {askable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {displayName(p)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className="font-semibold">
                  {askable.length === 1 ? t("askWhatOne", { name: askable[0].first_name }) : t("askWhat")}
                </span>
                <textarea name="body" required maxLength={300} rows={3} placeholder={t("askPlaceholder")} className="field py-3" />
              </label>
              <SubmitButton>{t("askSend")}</SubmitButton>
            </form>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t("storiesTitle")}</h2>
          {stories.length === 0 ? (
            <p className="text-muted">{t("storiesEmpty")}</p>
          ) : (
            <StoryList
              familyId={familyId}
              items={stories}
              urls={urls}
              memberName={memberName}
              personUser={personUser}
              me={{ userId: data.user.id, isAdmin: data.isAdmin }}
              personLabel={label}
            />
          )}
        </section>
      </main>
    </div>
  );
}
