// "Ask Grandpa": weekly life questions for older relatives, answered by voice
// or text. Shared by server and client.

/** Longest voice answer. About 100 KB a minute, so at most ~0.5 MB. */
export const MAX_VOICE_MS = 5 * 60 * 1000;
/** Stop early if a phone records bigger files than asked (the bucket takes 1 MB). */
export const MAX_VOICE_BYTES = 950 * 1024;
/** Opus at 12 kbit/s mono: clear speech, about 90 KB a minute. */
export const VOICE_BITS_PER_SECOND = 12_000;
/** How many questions the bank has (keys "1".."52" in askBank; also private.bank_size() in SQL). */
export const BANK_SIZE = 52;

export const VOICE_TYPES = ["audio/webm", "audio/ogg", "audio/mp4"] as const;
export type VoiceType = (typeof VOICE_TYPES)[number];

export type Question = {
  id: string;
  person_id: string;
  bank_id: number | null;
  body: string | null;
  week: string | null;
  asked_by: string | null;
  created_at: string;
};

/** The question in the reader's language: bank questions are stored by number. */
export function questionText(q: Pick<Question, "bank_id" | "body">, bank: (key: string) => string) {
  if (q.body) return q.body;
  if (q.bank_id && q.bank_id >= 1 && q.bank_id <= BANK_SIZE) return bank(String(q.bank_id));
  return "";
}

/** "1:05" */
export function clock(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
