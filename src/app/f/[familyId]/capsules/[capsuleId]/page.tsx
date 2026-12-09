import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackHeader, InnerPage } from "@/components/back-header";
import { ConfirmDelete } from "@/components/confirm-delete";
import { VoicePlayer } from "@/components/voice-player";
import { requireUser } from "@/lib/auth";
import { capsuleWhen, type CapsuleMeta } from "@/lib/capsules";
import { nameList } from "@/lib/history";
import { signKeys } from "@/lib/moments-data";
import { dayShort, today as todayIn } from "@/lib/moments";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import { deleteCapsule } from "../actions";

/** One capsule: the letter, photo and voice inside once it may be opened. */
export default async function CapsulePage({ params }: PageProps<"/f/[familyId]/capsules/[capsuleId]">) {
  const { familyId, capsuleId } = await params;
  if (!isUuid(capsuleId)) notFound();
  const supabase = await createClient();
  const [user, { data: list }, { data: row }, { data: people }, { data: roles }] = await Promise.all([
    requireUser(`/f/${familyId}/capsules/${capsuleId}`),
    supabase.rpc("family_capsules", { fid: familyId }),
    supabase.from("time_capsules").select("body, photo_key, voice_key, voice_ms").eq("id", capsuleId).maybeSingle(),
    supabase.from("persons").select("id, first_name").eq("family_id", familyId),
    supabase.from("family_members").select("user_id, role").eq("family_id", familyId),
  ]);
  const meta = ((list ?? []) as CapsuleMeta[]).find((c) => c.id === capsuleId);
  if (!meta) notFound();
  const urls = row ? await signKeys([row.photo_key, row.voice_key].filter((k): k is string => Boolean(k))) : new Map<string, string>();

  const t = await getTranslations("capsules");
  const locale = await getLocale();
  const today = todayIn();
  const firstName = new Map((people ?? []).map((p) => [p.id as string, p.first_name as string]));
  const forWhom = meta.for_everyone
    ? t("forEveryone")
    : t("forPeople", { names: nameList(meta.recipient_ids.map((id) => firstName.get(id) ?? "…"), locale) });
  const mine = meta.created_by === user.id;
  const role = (roles ?? []).find((r) => r.user_id === user.id)?.role;
  const canDelete = mine || role === "owner" || role === "admin";
  const written = dayShort(meta.created_at.slice(0, 10), locale);

  return (
    <div className="flex min-h-full flex-col">
      <BackHeader href={`/f/${familyId}/capsules`} label={t("title")} />
      <InnerPage>
        {row && meta.is_open ? (
          <section className="card flex flex-col gap-4 bg-[#fffaf2]">
            <p className="text-center text-5xl" aria-hidden>💌</p>
            <h1 className="text-center text-2xl font-bold">{t("fromName", { name: meta.author_name ?? "…" })}</h1>
            <p className="text-center text-muted">
              {t("writtenOn", { date: written })} · {forWhom}
            </p>
            {row.body && <p className="font-serif text-xl leading-relaxed whitespace-pre-line">{row.body}</p>}
            {row.photo_key && urls.get(row.photo_key) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls.get(row.photo_key)} alt="" className="w-full rounded-2xl" />
            )}
            {row.voice_key && urls.get(row.voice_key) && <VoicePlayer src={urls.get(row.voice_key)!} durationMs={row.voice_ms} />}
          </section>
        ) : (
          <section className="card flex flex-col items-center gap-2 py-8 text-center">
            <p className="text-6xl" aria-hidden>🔒</p>
            <h1 className="text-2xl font-bold">{forWhom}</h1>
            <p className="text-lg">
              {t("opensOn", { date: dayShort(meta.opens_on, locale) })}
              {!meta.is_open && ` · ${capsuleWhen(today, meta.opens_on, t)}`}
            </p>
            <p className="text-muted">{mine ? t("fromYou") : t("fromName", { name: meta.author_name ?? "…" })}</p>
            {!meta.is_open && !row && <p className="mt-2 text-muted">{t("sealedHint")}</p>}
          </section>
        )}

        {/* The author can read their own sealed capsule. */}
        {row && !meta.is_open && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">{t("onlyYouSee")}</h2>
            <div className="card flex flex-col gap-3">
              {row.body && <p className="text-lg whitespace-pre-line">{row.body}</p>}
              {row.photo_key && urls.get(row.photo_key) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={urls.get(row.photo_key)} alt="" className="w-full rounded-2xl" />
              )}
              {row.voice_key && urls.get(row.voice_key) && <VoicePlayer src={urls.get(row.voice_key)!} durationMs={row.voice_ms} />}
            </div>
          </section>
        )}

        {canDelete && (
          <ConfirmDelete
            action={deleteCapsule.bind(null, familyId, capsuleId)}
            label={t("delete")}
            question={t("deleteConfirm")}
            yes={t("deleteYes")}
            no={t("deleteNo")}
          />
        )}
      </InnerPage>
    </div>
  );
}
