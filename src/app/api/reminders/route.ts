// Sends birthday and remembrance-day reminders, and "Ask Grandpa" questions
// and answers, as web push notifications.
//
// Nobody calls this by hand: every hour the database (pg_cron) posts a fresh
// one-time key here. With that key we ask the database what is due and who
// should get it. A request without a valid key gets nothing.

import { createClient } from "@supabase/supabase-js";
import { createTranslator } from "next-intl";
import * as webpush from "web-push";
import type { WebPushError } from "web-push";
import { isLocale, type Locale } from "@/i18n/config";
import { questionText } from "@/lib/ask";
import { supabaseKey, supabaseUrl } from "@/lib/env";
import en from "@/messages/en.json";
import ru from "@/messages/ru.json";
import uz from "@/messages/uz.json";

export const maxDuration = 60;

type Recipient = { endpoint: string; p256dh: string; auth: string; locale: string; is_self?: boolean };
type Item = {
  kind: "birthday" | "memorial";
  family_id: string;
  family_name: string;
  person_id: string;
  name: string;
  first_name: string;
  years: number | null;
  recipients: Recipient[];
};
type Job = { vapid_public: string | null; vapid_private: string | null; tests: Recipient[]; items: Item[] };
type QuestionItem = {
  kind: "weekly" | "asked" | "answered";
  question_id: string;
  family_id: string;
  person_id: string;
  first_name: string;
  name: string;
  bank_id: number | null;
  body: string | null;
  actor_name: string | null;
  recipients: Recipient[];
};

const messages = { uz, ru, en };
const translators = new Map<Locale, ReturnType<typeof makeTranslator>>();
function makeTranslator(locale: Locale) {
  const push = createTranslator({ locale, messages: messages[locale], namespace: "push" });
  const bank = createTranslator({ locale, messages: messages[locale], namespace: "askBank" });
  return Object.assign(push, { bank: (key: string) => bank(key as never) });
}
function tr(locale: string) {
  const l: Locale = isLocale(locale) ? locale : "uz";
  if (!translators.has(l)) translators.set(l, makeTranslator(l));
  return translators.get(l)!;
}

type Payload = { title: string; body: string; url: string; tag: string };

function payloadFor(item: Item, r: Recipient): Payload {
  const t = tr(r.locale);
  const url = `/f/${item.family_id}/p/${item.person_id}`;
  const tag = `${item.kind}-${item.person_id}`;
  const vars = { name: item.name, first: item.first_name, years: item.years ?? 0 };
  if (item.kind === "memorial") {
    return { title: t("memorialTitle", vars), body: t("memorialBody", vars), url, tag };
  }
  if (r.is_self) return { title: t("selfTitle", vars), body: t("selfBody", vars), url: `/f/${item.family_id}`, tag };
  return { title: t("birthdayTitle", vars), body: t("birthdayBody", vars), url, tag };
}

/**
 * Question pushes. The person asked gets their question; everyone else gets
 * one "new questions this week" message per family (not one per grandparent).
 */
function questionPayloads(items: QuestionItem[]) {
  const out: { r: Recipient; p: Payload }[] = [];
  const weeklyOthers = new Map<string, { r: Recipient; family: string; names: string[] }>();
  for (const item of items) {
    for (const r of item.recipients) {
      const t = tr(r.locale);
      const q = questionText(item, t.bank);
      const answerUrl = `/f/${item.family_id}/ask/${item.question_id}`;
      if (item.kind === "weekly") {
        if (r.is_self) {
          out.push({ r, p: { title: t("weeklySelfTitle"), body: q, url: answerUrl, tag: `ask-${item.question_id}` } });
        } else {
          const key = `${r.endpoint} ${item.family_id}`;
          const entry = weeklyOthers.get(key) ?? { r, family: item.family_id, names: [] };
          entry.names.push(item.first_name);
          weeklyOthers.set(key, entry);
        }
      } else if (item.kind === "asked") {
        out.push({
          r,
          p: { title: t("askedTitle", { name: item.actor_name ?? "…" }), body: q, url: answerUrl, tag: `ask-${item.question_id}` },
        });
      } else if (!r.is_self) {
        out.push({
          r,
          p: {
            title: t("answeredTitle", { first: item.first_name }),
            body: q,
            url: `/f/${item.family_id}/p/${item.person_id}#story`,
            tag: `answer-${item.question_id}`,
          },
        });
      }
    }
  }
  for (const { r, family, names } of weeklyOthers.values()) {
    const t = tr(r.locale);
    const list = new Intl.ListFormat(r.locale === "uz" ? "uz-Latn" : r.locale, { type: "conjunction" }).format(names);
    out.push({
      r,
      p: { title: t("weeklyTitle"), body: t("weeklyBody", { names: list }), url: `/f/${family}/ask`, tag: `ask-week-${family}` },
    });
  }
  return out;
}

export async function POST(request: Request) {
  const { token } = (await request.json().catch(() => ({}))) as { token?: unknown };
  if (typeof token !== "string" || token.length < 32) return new Response("no", { status: 401 });

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
  const [{ data, error }, { data: qData, error: qError }] = await Promise.all([
    supabase.rpc("reminder_job", { tok: token }),
    supabase.rpc("question_job", { tok: token }),
  ]);
  if (error || !data) return new Response("no", { status: 401 });
  const job = data as Job;
  // Before the Ask Grandpa migration this function does not exist yet: just skip it.
  if (qError) console.error("question_job", qError.message);
  const questionItems = ((qData as { items?: QuestionItem[] } | null)?.items ?? []) as QuestionItem[];

  // The very first run makes the push keys and keeps them in the database.
  let publicKey = job.vapid_public;
  let privateKey = job.vapid_private;
  if (!publicKey || !privateKey) {
    const made = webpush.generateVAPIDKeys();
    const { data: saved, error: saveError } = await supabase.rpc("save_vapid_keys", {
      tok: token,
      pub: made.publicKey,
      priv: made.privateKey,
    });
    if (saveError || !saved) return new Response("could not save keys", { status: 500 });
    ({ public: publicKey, private: privateKey } = saved as { public: string; private: string });
  }
  const vapidDetails = { subject: "https://family-tree-lac-seven.vercel.app", publicKey, privateKey };

  const sends: { r: Recipient; p: Payload }[] = [];
  for (const r of job.tests ?? []) {
    const t = tr(r.locale);
    sends.push({ r, p: { title: t("testTitle"), body: t("testBody"), url: "/", tag: "test" } });
  }
  for (const item of job.items ?? []) {
    for (const r of item.recipients) sends.push({ r, p: payloadFor(item, r) });
  }
  sends.push(...questionPayloads(questionItems));

  const gone: string[] = [];
  let sent = 0;
  for (let i = 0; i < sends.length; i += 20) {
    const results = await Promise.allSettled(
      sends.slice(i, i + 20).map(({ r, p }) =>
        webpush.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          JSON.stringify(p),
          { TTL: 12 * 60 * 60, urgency: "normal", vapidDetails },
        ),
      ),
    );
    results.forEach((res, j) => {
      if (res.status === "fulfilled") sent++;
      else {
        const code = (res.reason as WebPushError)?.statusCode;
        // 404/410: the phone turned notifications off or the app was removed.
        if (code === 404 || code === 410) gone.push(sends[i + j].r.endpoint);
        else console.error("push failed", code, (res.reason as Error)?.message);
      }
    });
  }
  if (gone.length) await supabase.rpc("drop_push_subscriptions", { tok: token, endpoints: gone });

  return Response.json({ sent, gone: gone.length, failed: sends.length - sent - gone.length });
}
