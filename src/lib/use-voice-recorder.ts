"use client";

// Records a short voice note in the browser: Opus at 12 kbit/s mono where the
// browser can (about 90 KB a minute), AAC in MP4 on older iPhones. Used by
// Ask Grandpa answers and time capsules.

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_VOICE_BYTES, MAX_VOICE_MS, VOICE_BITS_PER_SECOND, type VoiceType } from "@/lib/ask";

export type RecorderState =
  | { step: "idle" }
  | { step: "asking" } // waiting for microphone permission
  | { step: "recording"; startedAt: number }
  | { step: "recorded"; blob: Blob; url: string; durationMs: number; type: VoiceType }
  | { step: "saving" };

// Opus first (small); Safari on older iPhones only records AAC in MP4.
const CANDIDATES: [string, VoiceType][] = [
  ["audio/webm;codecs=opus", "audio/webm"],
  ["audio/ogg;codecs=opus", "audio/ogg"],
  ["audio/mp4;codecs=mp4a.40.2", "audio/mp4"],
  ["audio/mp4", "audio/mp4"],
];

export const VOICE_EXT: Record<VoiceType, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a" };

function pickFormat() {
  if (typeof MediaRecorder === "undefined") return null;
  return CANDIDATES.find(([m]) => MediaRecorder.isTypeSupported(m)) ?? null;
}

/** Errors are message keys: "micBlocked", "tooShort". */
export function useVoiceRecorder(maxMs = MAX_VOICE_MS) {
  const [state, setState] = useState<RecorderState>({ step: "idle" });
  const [now, setNow] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const timer = useRef<number | null>(null);
  const chunks = useRef<Blob[]>([]);
  const bytes = useRef(0);

  const cleanup = useCallback(() => {
    if (timer.current) cancelAnimationFrame(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only check after hydration
    setSupported(Boolean(navigator.mediaDevices?.getUserMedia) && pickFormat() !== null);
    return cleanup;
  }, [cleanup]);

  async function start() {
    setError(null);
    const format = pickFormat();
    if (!format) return setSupported(false);
    setState({ step: "asking" });
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setState({ step: "idle" });
      setError("micBlocked");
      return;
    }
    stream.current = media;
    const [mime, type] = format;
    const rec = new MediaRecorder(media, { mimeType: mime, audioBitsPerSecond: VOICE_BITS_PER_SECOND });
    recorder.current = rec;
    chunks.current = [];
    bytes.current = 0;
    const startedAt = Date.now();

    rec.ondataavailable = (e) => {
      if (!e.data.size) return;
      chunks.current.push(e.data);
      bytes.current += e.data.size;
      if (bytes.current >= MAX_VOICE_BYTES && rec.state === "recording") rec.stop();
    };
    rec.onstop = () => {
      const durationMs = Date.now() - startedAt;
      cleanup();
      const blob = new Blob(chunks.current, { type });
      if (blob.size < 500 || durationMs < 1000) {
        setState({ step: "idle" });
        setError("tooShort");
        return;
      }
      setState({ step: "recorded", blob, url: URL.createObjectURL(blob), durationMs, type });
    };
    rec.start(1000);
    setState({ step: "recording", startedAt });

    // Timer, stop at the limit, and a ring that moves with the voice.
    let analyser: AnalyserNode | null = null;
    try {
      const ctx = new AudioContext();
      audioCtx.current = ctx;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(media).connect(analyser);
    } catch {
      analyser = null;
    }
    const buf = new Uint8Array(256);
    const loop = () => {
      if (analyser) {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(Math.min(1, peak / 64));
      }
      const elapsed = Date.now() - startedAt;
      setNow(elapsed);
      if (elapsed >= maxMs && rec.state === "recording") rec.stop();
      else timer.current = requestAnimationFrame(loop);
    };
    timer.current = requestAnimationFrame(loop);
  }

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  function reset() {
    if (state.step === "recorded") URL.revokeObjectURL(state.url);
    setState({ step: "idle" });
    setNow(0);
  }

  return { state, setState, now, level, error, setError, supported, start, stop, reset, maxMs };
}
