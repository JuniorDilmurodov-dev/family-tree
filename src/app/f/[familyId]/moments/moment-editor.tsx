"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { compressPhoto } from "@/lib/photo";
import { photosDate } from "@/lib/exif-date";
import { MAX_PHOTOS } from "@/lib/moments";
import { PHOTO_BUCKET, thumbKey } from "@/lib/tree/photo-keys";
import { Spinner } from "@/components/submit-button";
import { deleteMoment, saveMoment, type NewPhoto } from "./actions";
import { takePickedFiles } from "./picked-files";

export type TagPerson = { id: string; name: string; initials: string; thumb: string | null; isMe: boolean };

type Item =
  | { id: string; kind: "saved"; mediaId: string; thumb: string | null }
  | { id: string; kind: "new"; preview: string | null; status: "working" | "done" | "error"; photo?: NewPhoto };

type Props = {
  familyId: string;
  people: TagPerson[];
  /** Day to use when the photos carry no date (today, or the day the person came from). */
  day: string;
  /** Opened from a day page: keep that day even if the photos say otherwise. */
  dayFixed?: boolean;
  today: string;
  backHref: string;
  moment?: { id: string; title: string; note: string; personIds: string[]; photos: { mediaId: string; thumb: string | null }[] };
};

/** Run `fn` on every item, at most `limit` at a time (phones choke on 10 big photos at once). */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}

export function MomentEditor({ familyId, people, day: initialDay, dayFixed, today, backHref, moment }: Props) {
  const t = useTranslations("moments");
  const te = useTranslations("errors");
  const [items, setItems] = useState<Item[]>(
    () => moment?.photos.map((p) => ({ id: p.mediaId, kind: "saved", mediaId: p.mediaId, thumb: p.thumb })) ?? [],
  );
  const [removed, setRemoved] = useState<string[]>([]);
  const [day, setDay] = useState(initialDay);
  const [dayFromPhoto, setDayFromPhoto] = useState(false);
  const dayTouched = useRef(Boolean(dayFixed || moment));
  const [title, setTitle] = useState(moment?.title ?? "");
  const [note, setNote] = useState(moment?.note ?? "");
  const [tagged, setTagged] = useState<Set<string>>(() => new Set(moment?.personIds ?? []));
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Uploads in flight, and files to clean up if the person leaves without saving.
  const uploads = useRef<Promise<void>[]>([]);
  const uploadedKeys = useRef<string[]>([]);
  const saved = useRef(false);
  const mounted = useRef(false);
  const started = useRef(false);
  // Finished uploads by item id, in the order the photos were picked.
  const order = useRef<string[]>([]);
  const done = useRef(new Map<string, NewPhoto>());

  function update(id: string, patch: Partial<Extract<Item, { kind: "new" }>>) {
    setItems((list) => list.map((it) => (it.id === id && it.kind === "new" ? { ...it, ...patch } : it)));
  }

  function addFiles(files: File[]) {
    setError(null);
    const room = MAX_PHOTOS - items.filter((i) => i.kind === "saved").length - items.filter((i) => i.kind === "new").length;
    const take = files.filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)).slice(0, Math.max(0, room));
    if (files.length > take.length) setError("tooManyPhotos");
    if (!take.length) return;

    const added = take.map((file) => ({ file, id: crypto.randomUUID() }));
    order.current.push(...added.map((a) => a.id));
    setItems((list) => [
      ...list,
      ...added.map(({ id }) => ({ id, kind: "new" as const, preview: null, status: "working" as const })),
    ]);

    if (!dayTouched.current) {
      photosDate(take).then((d) => {
        if (d && !dayTouched.current && d <= today) {
          setDay(d);
          setDayFromPhoto(true);
        }
      });
    }

    const storage = createClient().storage.from(PHOTO_BUCKET);
    const job = eachLimited(added, 2, async ({ file, id }) => {
      try {
        const photo = await compressPhoto(file, { maxSide: 1280, maxBytes: 280 * 1024 });
        update(id, { preview: URL.createObjectURL(photo.thumb) });
        const key = `${familyId}/${crypto.randomUUID()}.${photo.ext}`;
        const [a, b] = await Promise.all([
          storage.upload(key, photo.full, { contentType: photo.mime }),
          storage.upload(thumbKey(key), photo.thumb, { contentType: photo.mime }),
        ]);
        if (a.error || b.error) throw a.error ?? b.error;
        if (!order.current.includes(id)) {
          // Taken off while it was uploading.
          await storage.remove([key, thumbKey(key)]);
          return;
        }
        uploadedKeys.current.push(key);
        const photoInfo = { key, size: photo.full.size, width: photo.width, height: photo.height };
        done.current.set(id, photoInfo);
        update(id, {
          status: "done",
          photo: photoInfo,
        });
      } catch {
        update(id, { status: "error" });
      }
    });
    uploads.current.push(job);
  }

  // Photos picked on the calendar page start uploading at once.
  useEffect(() => {
    mounted.current = true;
    if (!started.current) {
      started.current = true;
      const files = takePickedFiles();
      if (files.length) queueMicrotask(() => addFiles(files));
    }
    return () => {
      mounted.current = false;
      // Leaving without saving: delete what was uploaded so it doesn't use space.
      setTimeout(() => {
        if (mounted.current || saved.current || !uploadedKeys.current.length) return;
        const keys = uploadedKeys.current.flatMap((k) => [k, thumbKey(k)]);
        uploadedKeys.current = [];
        createClient().storage.from(PHOTO_BUCKET).remove(keys);
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function removeItem(item: Item) {
    setItems((list) => list.filter((i) => i.id !== item.id));
    order.current = order.current.filter((id) => id !== item.id);
    done.current.delete(item.id);
    if (item.kind === "saved") setRemoved((r) => [...r, item.mediaId]);
    else if (item.photo) {
      uploadedKeys.current = uploadedKeys.current.filter((k) => k !== item.photo!.key);
      createClient().storage.from(PHOTO_BUCKET).remove([item.photo.key, thumbKey(item.photo.key)]);
    }
  }

  function toggle(id: string) {
    setTagged((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const working = items.some((i) => i.kind === "new" && i.status === "working");
  const failed = items.some((i) => i.kind === "new" && i.status === "error");

  function save() {
    setError(null);
    startTransition(async () => {
      await Promise.all(uploads.current);
      const newPhotos = order.current.flatMap((id) => done.current.get(id) ?? []);
      saved.current = true;
      const result = await saveMoment({
        familyId,
        momentId: moment?.id,
        day,
        title,
        note,
        personIds: [...tagged],
        newPhotos,
        removedMediaIds: removed,
      });
      if (result?.error) {
        saved.current = false;
        setError(result.error);
      }
    });
  }

  function remove() {
    if (!moment) return;
    startDelete(async () => {
      const result = await deleteMoment(familyId, moment.id);
      if (result?.error) setError(result.error);
    });
  }
  const q = query.trim().toLowerCase();
  const shownPeople = q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;
  const canSave = !pending && (items.length > 0 || note.trim().length > 0 || title.trim().length > 0 || Boolean(moment));

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <Link href={backHref} className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft">
          <span aria-hidden className="text-2xl">←</span> {t("cancel")}
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 pt-2 pb-36">
        <h1 className="text-2xl font-bold">{moment ? t("editTitle") : t("newTitle")}</h1>

        {/* 1. Photos */}
        <section className="flex flex-col gap-3">
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {items.length === 0 ? (
            <button type="button" onClick={() => fileInput.current?.click()} className="btn-primary min-h-24 text-xl">
              <span aria-hidden className="text-3xl">📷</span> {t("pickPhotos")}
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {items.map((item) => {
                const src = item.kind === "saved" ? item.thumb : item.preview;
                return (
                  <div key={item.id} className="relative aspect-square overflow-hidden rounded-2xl bg-sand">
                    {src && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" className="size-full object-cover" />
                    )}
                    {item.kind === "new" && item.status === "working" && (
                      <span className="absolute inset-0 grid place-items-center bg-black/25 text-white">
                        <Spinner />
                      </span>
                    )}
                    {item.kind === "new" && item.status === "error" && (
                      <span className="absolute inset-0 grid place-items-center bg-clay/80 p-1 text-center text-xs font-semibold text-white">
                        {t("photoNotUploaded")}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeItem(item)}
                      aria-label={t("removePhoto")}
                      className="absolute top-1 right-1 grid size-9 place-items-center rounded-full bg-black/55 text-lg text-white"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
              {items.length < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  aria-label={t("addMorePhotos")}
                  className="grid aspect-square place-items-center rounded-2xl border-2 border-dashed border-leaf/40 text-4xl text-leaf"
                >
                  +
                </button>
              )}
            </div>
          )}
        </section>

        {/* 2. Title (optional) */}
        <label className="flex flex-col gap-2">
          <span className="text-lg font-semibold">
            {t("titleLabel")} <span className="font-normal text-muted">({t("optional")})</span>
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder={t("titlePlaceholder")}
            className="field"
          />
        </label>

        {/* 3. When */}
        <label className="flex flex-col gap-2">
          <span className="text-lg font-semibold">{t("when")}</span>
          <input
            type="date"
            value={day}
            min="1800-01-01"
            max={today}
            required
            onChange={(e) => {
              dayTouched.current = true;
              setDayFromPhoto(false);
              if (e.target.value) setDay(e.target.value);
            }}
            className="field"
          />
          {dayFromPhoto && <span className="text-sm text-muted">📷 {t("dateFromPhoto")}</span>}
        </label>

        {/* 4. Who was there */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">
            {t("whoWasThere")}
            {tagged.size > 0 && <span className="font-normal text-muted"> · {tagged.size}</span>}
          </h2>
          {people.length > 12 && (
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPeople")} className="field" />
          )}
          <div className="flex flex-wrap gap-2">
            {shownPeople.map((p) => {
              const on = tagged.has(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p.id)}
                  aria-pressed={on}
                  className={`flex min-h-12 items-center gap-2 rounded-full py-1 pr-4 pl-1 text-base font-semibold ring-2 transition ${
                    on ? "bg-leaf text-white ring-leaf" : "bg-white text-ink ring-sand"
                  }`}
                >
                  <span
                    className={`grid size-10 shrink-0 place-items-center overflow-hidden rounded-full text-sm font-bold ${
                      on ? "bg-white/20" : "bg-leaf-soft text-leaf"
                    }`}
                  >
                    {on && !p.thumb ? (
                      "✓"
                    ) : p.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.thumb} alt="" className="size-full object-cover" />
                    ) : (
                      p.initials
                    )}
                  </span>
                  {p.name}
                  {p.isMe && <span className={on ? "font-normal text-white/80" : "font-normal text-muted"}>({t("me")})</span>}
                </button>
              );
            })}
            {!people.length && <p className="text-muted">{t("noPeopleYet")}</p>}
          </div>
        </section>

        {/* 5. Description (optional) */}
        <label className="flex flex-col gap-2">
          <span className="text-lg font-semibold">
            {t("note")} <span className="font-normal text-muted">({t("optional")})</span>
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

        {moment && (
          <div className="flex flex-col gap-2 pt-4">
            {!confirmDelete ? (
              <button type="button" onClick={() => setConfirmDelete(true)} className="btn-ghost text-clay">
                {t("delete")}
              </button>
            ) : (
              <div className="card flex flex-col gap-3 ring-clay/40">
                <p className="text-lg">{t("deleteConfirm")}</p>
                <button type="button" onClick={remove} disabled={deleting} className="btn bg-clay text-white">
                  {deleting && <Spinner />} {t("deleteYes")}
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary">
                  {t("deleteNo")}
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Save stays under the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-sand bg-cream/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {error && (
            <p role="alert" className="text-center font-semibold text-clay">
              {error === "tooManyPhotos" ? t("tooManyPhotos", { max: MAX_PHOTOS }) : te(error)}
            </p>
          )}
          {!error && failed && <p className="text-center text-sm text-clay">{t("someFailed")}</p>}
          <button type="button" onClick={save} disabled={!canSave} className="btn-primary">
            {pending && <Spinner />}
            {pending && working ? t("uploading") : t("save")}
          </button>
        </div>
      </div>
    </div>
  );
}
