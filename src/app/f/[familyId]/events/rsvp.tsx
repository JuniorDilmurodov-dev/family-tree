"use client";

import { useOptimistic, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setRsvp } from "./actions";

/** Two big buttons: "I'll come" and "I can't come". */
export function Rsvp({ familyId, eventId, answer }: { familyId: string; eventId: string; answer: "yes" | "no" | null }) {
  const t = useTranslations("events");
  const [shown, setShown] = useOptimistic(answer);
  const [, start] = useTransition();
  function choose(a: "yes" | "no") {
    const next = shown === a ? null : a;
    start(async () => {
      setShown(next);
      await setRsvp(familyId, eventId, next);
    });
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => choose("yes")}
        aria-pressed={shown === "yes"}
        className={`btn ring-2 ${shown === "yes" ? "bg-leaf text-white ring-leaf" : "bg-white text-ink ring-sand"}`}
      >
        {shown === "yes" ? "✓ " : "🙋 "}
        {t("yes")}
      </button>
      <button
        type="button"
        onClick={() => choose("no")}
        aria-pressed={shown === "no"}
        className={`btn ring-2 ${shown === "no" ? "bg-clay text-white ring-clay" : "bg-white text-ink ring-sand"}`}
      >
        {shown === "no" ? "✓ " : ""}
        {t("no")}
      </button>
    </div>
  );
}
