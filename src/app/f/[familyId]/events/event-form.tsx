"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BackHeader } from "@/components/back-header";
import { Spinner } from "@/components/submit-button";
import { saveEvent } from "./actions";

type Initial = { id: string; title: string; day: string; time: string; place: string; note: string };

/** Name, day, and (if known) time and place. That's all a gathering needs. */
export function EventForm({ familyId, today, event, backHref }: { familyId: string; today: string; event?: Initial; backHref: string }) {
  const t = useTranslations("events");
  const tm = useTranslations("moments");
  const te = useTranslations("errors");
  const [title, setTitle] = useState(event?.title ?? "");
  const [day, setDay] = useState(event?.day ?? "");
  const [time, setTime] = useState(event?.time ?? "");
  const [place, setPlace] = useState(event?.place ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    setError(null);
    start(async () => {
      const res = await saveEvent({ familyId, eventId: event?.id, title, day, time, place, note });
      if (res?.error) setError(res.error);
    });
  }

  const optional = <span className="font-normal text-muted">({tm("optional")})</span>;

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={backHref} label={tm("cancel")} />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 pt-2 pb-36">
        <h1 className="text-2xl font-bold">{event ? t("editTitle") : t("newTitle")}</h1>

        <label className="flex flex-col gap-2">
          <span className="text-lg font-semibold">{t("name")}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={t("namePlaceholder")} className="field" />
        </label>

        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <label className="flex flex-col gap-2">
            <span className="text-lg font-semibold">{t("day")}</span>
            <input
              type="date"
              value={day}
              min={event ? undefined : today}
              max="2100-01-01"
              onChange={(e) => setDay(e.target.value)}
              className="field px-3"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-lg font-semibold">
              {t("time")} {optional}
            </span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="field px-3" />
          </label>
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-lg font-semibold">
            {t("place")} {optional}
          </span>
          <input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={200} placeholder={t("placePlaceholder")} className="field" />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-lg font-semibold">
            {t("note")} {optional}
          </span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder={t("notePlaceholder")}
            className="field min-h-24 py-3"
          />
        </label>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-sand bg-cream/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {error && (
            <p role="alert" className="text-center font-semibold text-clay">
              {te(error)}
            </p>
          )}
          {!event && <p className="text-center text-sm text-muted">{t("willTell")}</p>}
          <button type="button" onClick={save} disabled={pending || !title.trim() || !day} className="btn-primary">
            {pending && <Spinner />}
            {event ? t("save") : t("create")}
          </button>
        </div>
      </div>
    </div>
  );
}
