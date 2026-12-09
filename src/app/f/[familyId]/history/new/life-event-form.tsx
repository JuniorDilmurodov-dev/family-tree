"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BackHeader } from "@/components/back-header";
import { PeoplePicker } from "@/components/people-picker";
import { Spinner } from "@/components/submit-button";
import { LIFE_ICON, LIFE_KINDS, type LifeKind } from "@/lib/history";
import type { TagPerson } from "../../moments/moment-editor";
import { saveLifeEvent } from "../actions";

/** What happened, to whom, when. Only the year is needed; the exact day is optional. */
export function LifeEventForm({ familyId, people, today }: { familyId: string; people: TagPerson[]; today: string }) {
  const t = useTranslations("history");
  const tm = useTranslations("moments");
  const te = useTranslations("errors");
  const [kind, setKind] = useState<LifeKind | null>(null);
  const [who, setWho] = useState<Set<string>>(new Set());
  const [year, setYear] = useState("");
  const [exact, setExact] = useState(false);
  const [day, setDay] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle(id: string) {
    setWho((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function save() {
    if (!kind) return;
    setError(null);
    start(async () => {
      const res = await saveLifeEvent({ familyId, kind, when: exact ? day : year, title, personIds: [...who] });
      if (res?.error) setError(res.error);
    });
  }

  const when = exact ? day : year;
  const canSave = Boolean(kind) && Boolean(when) && (kind !== "other" || title.trim().length > 0) && !pending;
  const maxYear = Number(today.slice(0, 4));

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={`/f/${familyId}/history`} label={tm("cancel")} />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 pt-2 pb-36">
        <h1 className="text-2xl font-bold">{t("addTitle")}</h1>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t("whatHappened")}</h2>
          <div className="grid grid-cols-2 gap-2">
            {LIFE_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                aria-pressed={kind === k}
                className={`flex min-h-16 items-center gap-2 rounded-2xl px-3 text-left text-lg font-semibold ring-2 transition ${
                  kind === k ? "bg-leaf text-white ring-leaf" : "bg-white ring-sand"
                }`}
              >
                <span className="text-2xl" aria-hidden>{LIFE_ICON[k]}</span>
                {t(`kind.${k}`)}
              </button>
            ))}
          </div>
        </section>

        {kind && (
          <>
            <label className="flex flex-col gap-2">
              <span className="text-lg font-semibold">
                {t("details")} {kind !== "other" && <span className="font-normal text-muted">({tm("optional")})</span>}
              </span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={300}
                placeholder={t(`placeholder.${kind}`)}
                className="field"
              />
            </label>

            <section className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">{t("whenLabel")}</h2>
              {exact ? (
                <input
                  type="date"
                  value={day}
                  min="1800-01-01"
                  max="2100-01-01"
                  onChange={(e) => setDay(e.target.value)}
                  className="field"
                />
              ) : (
                <input
                  type="number"
                  inputMode="numeric"
                  value={year}
                  min={1800}
                  max={maxYear + 10}
                  placeholder={t("yearPlaceholder")}
                  onChange={(e) => setYear(e.target.value.slice(0, 4))}
                  className="field"
                />
              )}
              <button type="button" onClick={() => setExact(!exact)} className="self-start min-h-11 px-1 font-medium text-leaf underline">
                {exact ? t("onlyYear") : t("knowExactDay")}
              </button>
            </section>

            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">
                {t("who")}
                {who.size > 0 && <span className="font-normal text-muted"> · {who.size}</span>}
              </h2>
              <PeoplePicker
                people={people}
                selected={who}
                onToggle={toggle}
                meLabel={tm("me")}
                searchLabel={tm("searchPeople")}
                emptyLabel={tm("noPeopleYet")}
              />
            </section>
          </>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-sand bg-cream/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {error && (
            <p role="alert" className="text-center font-semibold text-clay">
              {te(error)}
            </p>
          )}
          <button type="button" onClick={save} disabled={!canSave} className="btn-primary">
            {pending && <Spinner />}
            {t("save")}
          </button>
        </div>
      </div>
    </div>
  );
}
