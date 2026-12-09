import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SubmitButton } from "@/components/submit-button";
import { questionText } from "@/lib/ask";
import { QUESTION_COLUMNS, type QuestionWithAnswer } from "@/lib/ask-data";
import { createClient } from "@/lib/supabase/server";
import { loadFamilyTree, photoUrls } from "@/lib/tree/data";
import { displayName, initials } from "@/lib/tree/person";
import { skipQuestion } from "../actions";
import { AnswerForm } from "../answer-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One question, big, with the record button. */
export default async function AnswerPage({ params }: PageProps<"/f/[familyId]/ask/[questionId]">) {
  const { familyId, questionId } = await params;
  if (!UUID.test(questionId)) notFound();
  const supabase = await createClient();
  const [data, { data: row }] = await Promise.all([
    loadFamilyTree(familyId, `/f/${familyId}/ask/${questionId}`),
    supabase.from("questions").select(`${QUESTION_COLUMNS}, skipped_at`).eq("id", questionId).eq("family_id", familyId).maybeSingle(),
  ]);
  const q = row as unknown as (QuestionWithAnswer & { skipped_at: string | null }) | null;
  if (!q) notFound();
  const person = data.byId.get(q.person_id);
  if (!person) notFound();
  if (q.answers.length) redirect(`/f/${familyId}/p/${person.id}#story`);
  if (q.skipped_at) redirect(`/f/${familyId}/ask`);

  const t = await getTranslations("ask");
  const bank = await getTranslations("askBank");
  const thumbs = await photoUrls(data, "full", [person.id]);
  const photo = thumbs.get(person.id);
  const isMe = data.me.person_id === person.id;
  const asker = q.asked_by ? (data.members.find((m) => m.user_id === q.asked_by)?.display_name ?? "…") : null;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link
          href={`/f/${familyId}/ask`}
          className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft"
        >
          <span aria-hidden className="text-2xl">←</span> {t("title")}
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <section className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-24 place-items-center overflow-hidden rounded-full bg-leaf-soft text-3xl font-bold text-leaf shadow-sm">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" className="size-full object-cover" />
            ) : (
              initials(person)
            )}
          </span>
          <p className="text-lg font-semibold text-muted">
            {isMe
              ? asker
                ? t("askedYou", { name: asker })
                : t("forYouThisWeek")
              : asker
                ? t("askedPerson", { asker, name: displayName(person) })
                : t("forPersonThisWeek", { name: displayName(person) })}
          </p>
          <h1 className="text-3xl leading-tight font-bold">{questionText(q, bank)}</h1>
        </section>

        <AnswerForm familyId={familyId} questionId={q.id} name={isMe ? "" : person.first_name} />

        {q.week && (
          <form action={skipQuestion.bind(null, familyId, q.id)} className="flex flex-col">
            <SubmitButton className="btn-ghost text-muted">{t("anotherQuestion")}</SubmitButton>
          </form>
        )}
      </main>
    </div>
  );
}
