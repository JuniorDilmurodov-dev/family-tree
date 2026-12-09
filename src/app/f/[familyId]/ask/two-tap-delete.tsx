"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/submit-button";
import { deleteAnswer, deleteQuestion } from "./actions";

/** Delete takes two taps, so a story is not lost by accident. */
export function TwoTapDelete(
  props:
    | { kind: "answer"; familyId: string; personId: string; id: string }
    | { kind: "question"; familyId: string; id: string },
) {
  const t = useTranslations("ask");
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="min-h-11 px-2 text-sm font-medium text-muted underline">
        {props.kind === "answer" ? t("deleteAnswer") : t("deleteQuestion")}
      </button>
    );
  }
  const run = () =>
    props.kind === "answer"
      ? deleteAnswer(props.familyId, props.personId, props.id)
      : deleteQuestion(props.familyId, props.id);
  return (
    <span className="flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(run)}
        className="flex min-h-11 items-center gap-2 rounded-full bg-clay px-4 text-sm font-semibold text-white"
      >
        {pending && <Spinner />}
        {t("deleteYes")}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="min-h-11 px-3 text-sm font-medium text-muted">
        {t("deleteNo")}
      </button>
    </span>
  );
}
