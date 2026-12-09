"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BackHeader } from "@/components/back-header";
import { PeoplePicker } from "@/components/people-picker";
import { Spinner } from "@/components/submit-button";
import { clock } from "@/lib/ask";
import { addDays, addYears } from "@/lib/events";
import { compressPhoto } from "@/lib/photo";
import { createClient } from "@/lib/supabase/client";
import { PHOTO_BUCKET } from "@/lib/tree/photo-keys";
import { useVoiceRecorder, VOICE_EXT } from "@/lib/use-voice-recorder";
import type { TagPerson } from "../../moments/moment-editor";
import { sealCapsule } from "../actions";

export type CapsulePerson = TagPerson & { firstName: string; birthDay: string | null };

type Photo = { preview: string; blob: Blob; ext: string; mime: string };

/**
 * For whom, when it opens, and what is inside (words, a photo, a voice
 * message: any of them). Files are uploaded when the capsule is sealed.
 */
export function CapsuleForm({ familyId, people, today }: { familyId: string; people: CapsulePerson[]; today: string }) {
  const t = useTranslations("capsules");
  const ta = useTranslations("ask");
  const tm = useTranslations("moments");
  const te = useTranslations("errors");
  const [capsuleId] = useState(() => crypto.randomUUID());
  const [everyone, setEveryone] = useState(false);
  const [who, setWho] = useState<Set<string>>(new Set());
  const [opensOn, setOpensOn] = useState("");
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const voice = useVoiceRecorder();
  const rec = voice.state;

  useEffect(() => () => (photo ? URL.revokeObjectURL(photo.preview) : undefined), [photo]);

  function toggle(id: string) {
    setEveryone(false);
    setWho((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPhotoBusy(true);
    try {
      const p = await compressPhoto(file, { maxSide: 1280, maxBytes: 280 * 1024 });
      setPhoto({ preview: URL.createObjectURL(p.full), blob: p.full, ext: p.ext, mime: p.mime });
    } catch {
      setError("photoFailed");
    } finally {
      setPhotoBusy(false);
    }
  }

  // Quick choices: "Aziz's 18th birthday" for each chosen person with a known birthday, and 1/5/10 years.
  const quick = useMemo(() => {
    const out: { label: string; day: string }[] = [];
    for (const p of people) {
      if (!who.has(p.id) || !p.birthDay) continue;
      for (const age of [18, 30]) {
        const day = addYears(p.birthDay, age);
        if (day > today) {
          out.push({ label: t("onBirthday", { name: p.firstName, age }), day });
          break;
        }
      }
    }
    for (const y of [1, 5, 10]) out.push({ label: t("inYears", { count: y }), day: addYears(today, y) });
    return out;
  }, [people, who, today, t]);

  const recorded = rec.step === "recorded" ? rec : null;
  const hasContent = body.trim().length > 0 || Boolean(photo) || Boolean(recorded);
  const canSeal = hasContent && (everyone || who.size > 0) && opensOn > today && !pending && !photoBusy && rec.step !== "recording";

  function seal() {
    setError(null);
    start(async () => {
      const storage = createClient().storage.from(PHOTO_BUCKET);
      const folder = `${familyId}/capsule/${capsuleId}`;
      let photoKey: string | null = null;
      let voiceInfo: { key: string; durationMs: number } | null = null;
      if (photo) {
        photoKey = `${folder}/${crypto.randomUUID()}.${photo.ext}`;
        const { error: e } = await storage.upload(photoKey, photo.blob, { contentType: photo.mime });
        if (e) return setError("photoFailed");
      }
      if (recorded) {
        const key = `${folder}/${crypto.randomUUID()}.${VOICE_EXT[recorded.type]}`;
        const { error: e } = await storage.upload(key, recorded.blob, { contentType: recorded.type });
        if (e) {
          if (photoKey) await storage.remove([photoKey]);
          return setError("uploadFailed");
        }
        voiceInfo = { key, durationMs: recorded.durationMs };
      }
      const res = await sealCapsule({
        familyId,
        capsuleId,
        opensOn,
        forEveryone: everyone,
        personIds: everyone ? [] : [...who],
        body,
        photoKey,
        voice: voiceInfo,
      });
      if (res?.error) setError(res.error);
    });
  }

  const errorText = error ? (te.has(error) ? te(error) : ta.has(error) ? ta(error) : te("failed")) : null;
  const voiceError = voice.error ? (ta.has(voice.error) ? ta(voice.error) : te("failed")) : null;

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={`/f/${familyId}/capsules`} label={tm("cancel")} />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-7 px-4 pt-2 pb-40">
        <div>
          <h1 className="text-2xl font-bold">{t("newTitle")}</h1>
          <p className="mt-1 text-lg text-muted">{t("newIntro")}</p>
        </div>

        {/* 1. For whom */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">1. {t("forWhom")}</h2>
          <button
            type="button"
            onClick={() => {
              setEveryone(!everyone);
              setWho(new Set());
            }}
            aria-pressed={everyone}
            className={`flex min-h-14 items-center gap-3 rounded-2xl px-4 text-lg font-semibold ring-2 ${
              everyone ? "bg-leaf text-white ring-leaf" : "bg-white ring-sand"
            }`}
          >
            <span aria-hidden className="text-2xl">👨‍👩‍👧‍👦</span> {t("everyone")}
          </button>
          <PeoplePicker
            people={people}
            selected={who}
            onToggle={toggle}
            meLabel={tm("me")}
            searchLabel={tm("searchPeople")}
            emptyLabel={tm("noPeopleYet")}
          />
        </section>

        {/* 2. When it opens */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">2. {t("whenOpens")}</h2>
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => setOpensOn(q.day)}
                aria-pressed={opensOn === q.day}
                className={`min-h-12 rounded-full px-4 font-semibold ring-2 ${
                  opensOn === q.day ? "bg-leaf text-white ring-leaf" : "bg-white ring-sand"
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={opensOn}
            min={addDays(today, 1)}
            max="2199-12-31"
            onChange={(e) => setOpensOn(e.target.value)}
            className="field"
            aria-label={t("whenOpens")}
          />
          {opensOn > today && <p className="text-muted">🔒 {t("opensOn", { date: opensOn.split("-").reverse().join(".") })}</p>}
        </section>

        {/* 3. What is inside */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">3. {t("whatInside")}</h2>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={5000}
            rows={6}
            placeholder={t("bodyPlaceholder")}
            className="field py-3"
          />

          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              pickPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {photo ? (
            <div className="relative overflow-hidden rounded-2xl bg-sand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.preview} alt="" className="max-h-80 w-full object-contain" />
              <button
                type="button"
                onClick={() => setPhoto(null)}
                aria-label={tm("removePhoto")}
                className="absolute top-2 right-2 grid size-11 place-items-center rounded-full bg-black/55 text-xl text-white"
              >
                ×
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => fileInput.current?.click()} disabled={photoBusy} className="btn-secondary">
              {photoBusy ? <Spinner /> : <span aria-hidden>📷</span>} {t("addPhoto")}
            </button>
          )}

          {voice.supported && (
            <div className="flex flex-col gap-2">
              {(rec.step === "idle" || rec.step === "asking") && (
                <button type="button" onClick={voice.start} disabled={rec.step === "asking"} className="btn-secondary">
                  <span aria-hidden>🎙️</span> {t("addVoice")}
                </button>
              )}
              {rec.step === "recording" && (
                <button type="button" onClick={voice.stop} className="btn bg-clay text-white">
                  <span className="size-4 animate-pulse rounded-sm bg-white" aria-hidden />
                  {ta("stopButton")} · <span className="tabular-nums">{clock(voice.now)}</span>
                </button>
              )}
              {recorded && (
                <div className="card flex flex-col gap-2 bg-leaf-soft p-3">
                  <p className="font-semibold">🎙️ {ta("listenBack", { time: clock(recorded.durationMs) })}</p>
                  <audio src={recorded.url} controls className="w-full" />
                  <button type="button" onClick={voice.reset} className="min-h-11 font-medium text-clay underline">
                    {t("removeVoice")}
                  </button>
                </div>
              )}
              {voiceError && <p className="text-clay">{voiceError}</p>}
            </div>
          )}
        </section>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-sand bg-cream/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {errorText && (
            <p role="alert" className="text-center font-semibold text-clay">
              {errorText}
            </p>
          )}
          <button type="button" onClick={seal} disabled={!canSeal} className="btn-primary min-h-16 text-xl">
            {pending ? <Spinner /> : <span aria-hidden>🔒</span>}
            {t("seal")}
          </button>
        </div>
      </div>
    </div>
  );
}
