"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/submit-button";
import { clock, MAX_VOICE_MS } from "@/lib/ask";
import { createClient } from "@/lib/supabase/client";
import { PHOTO_BUCKET } from "@/lib/tree/photo-keys";
import { useVoiceRecorder, VOICE_EXT } from "@/lib/use-voice-recorder";
import { saveAnswer } from "./actions";

/**
 * One big button: tap to start talking, tap again to stop. Then listen back,
 * and save or record again. Typing is there too, for those who prefer it.
 */
export function AnswerForm({ familyId, questionId, name }: { familyId: string; questionId: string; name: string }) {
  const t = useTranslations("ask");
  const te = useTranslations("errors");
  const voice = useVoiceRecorder();
  const { state, setState, now, level, error, setError, supported } = voice;
  const startRecording = voice.start;
  const stopRecording = voice.stop;
  const again = voice.reset;
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();

  function save() {
    setError(null);
    const recorded = state.step === "recorded" ? state : null;
    if (!recorded && !text.trim()) return setError("answerEmpty");
    start(async () => {
      let voice = null;
      if (recorded) {
        setState({ step: "saving" });
        const key = `${familyId}/voice/${crypto.randomUUID()}.${VOICE_EXT[recorded.type]}`;
        const { error: upErr } = await createClient()
          .storage.from(PHOTO_BUCKET)
          .upload(key, recorded.blob, { contentType: recorded.type });
        if (upErr) {
          setState(recorded);
          setError("uploadFailed");
          return;
        }
        voice = { key, size: recorded.blob.size, durationMs: recorded.durationMs, type: recorded.type };
      }
      const res = await saveAnswer({ familyId, questionId, text, voice });
      if (res?.error) {
        if (recorded) setState(recorded);
        setError(res.error);
      }
    });
  }

  const busy = pending || state.step === "saving";
  const left = MAX_VOICE_MS - now;
  const errorText = error ? (t.has(error) ? t(error) : te("failed")) : null;

  return (
    <div className="flex flex-col gap-5">
      {supported && !writing && (
        <section className="flex flex-col items-center gap-4 py-2">
          {(state.step === "idle" || state.step === "asking") && (
            <>
              <button
                type="button"
                onClick={startRecording}
                disabled={state.step === "asking"}
                className="grid size-44 place-items-center rounded-full bg-clay text-white shadow-lg ring-8 ring-clay/20 transition active:scale-95 disabled:opacity-70"
                aria-label={t("recordStart")}
              >
                <span className="flex flex-col items-center gap-1">
                  <span className="text-6xl" aria-hidden>🎙️</span>
                  <span className="text-lg font-bold">{t("recordButton")}</span>
                </span>
              </button>
              <p className="max-w-xs text-center text-lg text-muted">{name ? t("recordHint", { name }) : t("recordHintSelf")}</p>
            </>
          )}

          {state.step === "recording" && (
            <>
              <button
                type="button"
                onClick={stopRecording}
                className="relative grid size-44 place-items-center rounded-full bg-clay text-white shadow-lg transition active:scale-95"
                aria-label={t("recordStop")}
              >
                <span
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-clay/30"
                  style={{ transform: `scale(${1.08 + level * 0.35})`, transition: "transform 80ms linear" }}
                />
                <span className="relative flex flex-col items-center gap-1">
                  <span className="size-12 rounded-xl bg-white" aria-hidden />
                  <span className="text-lg font-bold">{t("stopButton")}</span>
                </span>
              </button>
              <p className="text-3xl font-bold tabular-nums" aria-live="off">
                <span className="mr-2 inline-block size-3 animate-pulse rounded-full bg-clay align-middle" aria-hidden />
                {clock(now)}
              </p>
              <p className={`text-center text-lg ${left < 30_000 ? "font-semibold text-clay" : "text-muted"}`}>
                {left < 30_000 ? t("timeLeft", { seconds: Math.ceil(left / 1000) }) : t("recordingHint")}
              </p>
            </>
          )}

          {(state.step === "recorded" || state.step === "saving") && (
            <div className="flex w-full flex-col gap-4">
              {state.step === "recorded" && (
                <div className="card flex flex-col gap-3 bg-leaf-soft">
                  <p className="text-lg font-semibold">{t("listenBack", { time: clock(state.durationMs) })}</p>
                  <audio src={state.url} controls className="w-full" />
                </div>
              )}
              <button type="button" onClick={save} disabled={busy} className="btn-primary min-h-16 text-xl">
                {busy && <Spinner />}
                {busy ? t("saving") : t("saveVoice")}
              </button>
              {!busy && (
                <button type="button" onClick={again} className="btn-secondary">
                  {t("recordAgain")}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {!supported && !writing && <p className="card bg-sand/40 text-lg">{t("noMic")}</p>}

      {errorText && (
        <p role="alert" className="rounded-2xl bg-clay/10 px-4 py-3 text-lg font-medium text-clay">
          {errorText}
        </p>
      )}

      {(writing || !supported) && (
        <section className="flex flex-col gap-3">
          <label htmlFor="answer-text" className="text-lg font-semibold">
            {t("writeLabel")}
          </label>
          <textarea
            id="answer-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={5000}
            rows={8}
            className="field py-3"
            placeholder={t("writePlaceholder")}
          />
          <button type="button" onClick={save} disabled={busy || !text.trim()} className="btn-primary">
            {busy && <Spinner />}
            {t("saveText")}
          </button>
        </section>
      )}

      {supported && (state.step === "idle" || writing) && (
        <button type="button" onClick={() => setWriting(!writing)} className="btn-ghost">
          {writing ? t("speakInstead") : t("writeInstead")}
        </button>
      )}
    </div>
  );
}
