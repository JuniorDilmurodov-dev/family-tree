"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { clock } from "@/lib/ask";

/** A big play button with a progress bar: easier than the browser's tiny player. */
export function VoicePlayer({ src, durationMs }: { src: string; durationMs: number | null }) {
  const t = useTranslations("ask");
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [failed, setFailed] = useState(false);
  // Recorded WebM files often report no length, so the saved one is used.
  const total = durationMs ?? 0;

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const tick = () => setPos(a.currentTime * 1000);
    const end = () => {
      setPlaying(false);
      setPos(0);
    };
    const pause = () => setPlaying(false);
    const play = () => {
      setPlaying(true);
      // Only one story plays at a time.
      document.querySelectorAll("audio").forEach((other) => other !== a && other.pause());
    };
    const fail = () => {
      setFailed(true);
      setPlaying(false);
    };
    a.addEventListener("timeupdate", tick);
    a.addEventListener("ended", end);
    a.addEventListener("pause", pause);
    a.addEventListener("play", play);
    a.addEventListener("error", fail);
    return () => {
      a.removeEventListener("timeupdate", tick);
      a.removeEventListener("ended", end);
      a.removeEventListener("pause", pause);
      a.removeEventListener("play", play);
      a.removeEventListener("error", fail);
    };
  }, []);

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => setFailed(true));
    else a.pause();
  }

  const pct = total ? Math.min(100, (pos / total) * 100) : 0;

  return (
    <div className="flex items-center gap-3">
      <audio ref={audio} src={src} preload="none" />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t("pause") : t("play")}
        className="grid size-14 shrink-0 place-items-center rounded-full bg-leaf text-2xl text-white shadow-sm active:scale-95"
      >
        <span aria-hidden>{playing ? "❚❚" : "▶"}</span>
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="h-2.5 overflow-hidden rounded-full bg-sand">
          <div className="h-full rounded-full bg-leaf transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm text-muted tabular-nums">
          {failed ? t("cannotPlay") : `${playing || pos ? `${clock(pos)} / ` : ""}${clock(total)}`}
        </span>
      </div>
    </div>
  );
}
