import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { VoicePlayer } from "@/components/voice-player";
import { questionText } from "@/lib/ask";
import type { QuestionWithAnswer } from "@/lib/ask-data";
import { formatDate } from "@/lib/tree/person";
import { TwoTapDelete } from "./two-tap-delete";

type Props = {
  familyId: string;
  items: QuestionWithAnswer[];
  urls: Map<string, string>;
  /** Display names of members, by user id. */
  memberName: (userId: string | null) => string | null;
  /** The account linked to each person, to say "told by X" only when someone else recorded. */
  personUser: (personId: string) => string | null;
  /** Who may delete: admins, the recorder, the person themselves. */
  me: { userId: string; isAdmin: boolean };
  /** When the list mixes people, show whose story each one is. */
  personLabel?: (personId: string) => { name: string; thumb: string | null; initials: string } | null;
};

/** Answered questions: the question, the recording and/or text, who and when. */
export async function StoryList({ familyId, items, urls, memberName, personUser, me, personLabel }: Props) {
  const t = await getTranslations("ask");
  const bank = await getTranslations("askBank");
  const locale = await getLocale();

  return (
    <ul className="flex flex-col gap-3">
      {items.map((q) => {
        const a = q.answers[0];
        const url = urls.get(a.id);
        const recorder = a.recorded_by && a.recorded_by !== personUser(q.person_id) ? memberName(a.recorded_by) : null;
        const label = personLabel?.(q.person_id);
        const canDelete = me.isAdmin || a.recorded_by === me.userId || personUser(q.person_id) === me.userId;
        return (
          <li key={q.id} className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-sand">
            {label && (
              <Link href={`/f/${familyId}/p/${q.person_id}#story`} className="flex items-center gap-2 font-semibold text-leaf">
                <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-leaf-soft text-sm font-bold">
                  {label.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={label.thumb} alt="" className="size-full object-cover" />
                  ) : (
                    label.initials
                  )}
                </span>
                {label.name}
              </Link>
            )}
            <p className="text-lg leading-snug font-bold">{questionText(q, bank)}</p>
            {url && <VoicePlayer src={url} durationMs={a.duration_ms} />}
            {a.body && <p className="text-lg leading-relaxed whitespace-pre-line">{a.body}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <span>
                {formatDate(a.created_at.slice(0, 10), "day", locale)}
                {recorder && ` · ${t("recordedBy", { name: recorder })}`}
              </span>
              {canDelete && <TwoTapDelete kind="answer" familyId={familyId} personId={q.person_id} id={a.id} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
