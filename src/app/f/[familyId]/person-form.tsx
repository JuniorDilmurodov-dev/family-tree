"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { compressPhoto } from "@/lib/photo";
import { PHOTO_BUCKET, thumbKey } from "@/lib/tree/photo-keys";
import type { Person } from "@/lib/tree/person";
import { Spinner } from "@/components/submit-button";
import { savePerson } from "./tree-actions";

type Props = {
  familyId: string;
  person?: Person;
  photoUrl?: string | null;
  /** Hidden fields sent with the form (rel, anchor, claim...). */
  hidden?: Record<string, string>;
  defaults?: Partial<Pick<Person, "first_name" | "last_name" | "gender">>;
  /** Show only name, gender and birth year at first; the rest under "More details". */
  compact?: boolean;
  submitLabel: string;
  children?: React.ReactNode;
};

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function dateParts(date: string | null | undefined, precision: Person["birth_date_precision"] | undefined) {
  if (!date) return { day: "", month: "", year: "" };
  const [y, m, d] = date.split("-");
  return {
    year: y,
    month: precision === "year" ? "" : String(Number(m)),
    day: precision === "day" ? String(Number(d)) : "",
  };
}

export function PersonForm({ familyId, person, photoUrl, hidden, defaults, compact, submitLabel, children }: Props) {
  const t = useTranslations("person");
  const te = useTranslations("errors");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [deceased, setDeceased] = useState(person?.is_deceased ?? false);
  const [gender, setGender] = useState<string>(person?.gender ?? defaults?.gender ?? "");
  // "Add father" already says it is a man: don't ask again.
  const genderKnown = !person && Boolean(defaults?.gender);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(photoUrl ?? null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const birth = dateParts(person?.birth_date, person?.birth_date_precision);
  const death = dateParts(person?.death_date, person?.death_date_precision);

  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setRemovePhoto(false);
    setPreview(URL.createObjectURL(f));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      if (file) {
        try {
          const photo = await compressPhoto(file);
          const key = `${familyId}/${crypto.randomUUID()}.${photo.ext}`;
          const storage = createClient().storage.from(PHOTO_BUCKET);
          const up1 = await storage.upload(key, photo.full, { contentType: photo.mime });
          const up2 = await storage.upload(thumbKey(key), photo.thumb, { contentType: photo.mime });
          if (up1.error || up2.error) throw up1.error ?? up2.error;
          fd.set("photo_key", key);
          fd.set("photo_size", String(photo.full.size));
          fd.set("photo_width", String(photo.width));
          fd.set("photo_height", String(photo.height));
        } catch {
          setError("photoFailed");
          return;
        }
      } else if (removePhoto) {
        fd.set("remove_photo", "1");
      }
      const result = await savePerson(fd);
      if (result?.error) setError(result.error);
    });
  }

  const details = (
    <>
      <Field label={t("patronymic")} hint={t("patronymicHint")}>
        <input name="patronymic" maxLength={80} defaultValue={person?.patronymic ?? ""} className="field" />
      </Field>
      <Field label={t("nickname")} hint={t("nicknameHint")}>
        <input name="nickname" maxLength={80} defaultValue={person?.nickname ?? ""} className="field" />
      </Field>
      <Field label={t("birthPlace")}>
        <input name="birth_place" maxLength={200} defaultValue={person?.birth_place ?? ""} className="field" />
      </Field>
      <Field label={t("occupation")} hint={t("occupationHint")}>
        <input name="occupation" maxLength={200} defaultValue={person?.occupation ?? ""} className="field" />
      </Field>

      <label className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-sand bg-white px-4 text-lg">
        <input
          type="checkbox"
          name="is_deceased"
          checked={deceased}
          onChange={(e) => setDeceased(e.target.checked)}
          className="size-6 accent-leaf"
        />
        {t("deceased")}
      </label>
      {deceased && (
        <div className="flex flex-col gap-4 rounded-3xl bg-sand/40 p-4">
          <DateField prefix="death" label={t("deathDate")} initial={death} />
          <Field label={t("burialPlace")}>
            <input name="burial_place" maxLength={200} defaultValue={person?.burial_place ?? ""} className="field" />
          </Field>
        </div>
      )}

      <Field label={t("bio")} hint={t("bioHint")}>
        <textarea
          name="bio"
          rows={5}
          maxLength={10000}
          defaultValue={person?.bio ?? ""}
          className="field min-h-32 py-3"
        />
      </Field>
    </>
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <input type="hidden" name="family_id" value={familyId} />
      {person && <input type="hidden" name="person_id" value={person.id} />}
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}

      {/* Photo */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-full bg-leaf-soft text-4xl text-leaf ring-4 ring-white"
          aria-label={t("photoAdd")}
        >
          {preview && !removePhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-full object-cover" />
          ) : (
            <span aria-hidden>📷</span>
          )}
        </button>
        <div className="flex flex-col items-start gap-1">
          <button type="button" onClick={() => fileInput.current?.click()} className="min-h-11 font-semibold text-leaf">
            {preview && !removePhoto ? t("photoChange") : t("photoAdd")}
          </button>
          {preview && !removePhoto && (
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setRemovePhoto(true);
                if (fileInput.current) fileInput.current.value = "";
              }}
              className="min-h-11 text-sm text-muted underline"
            >
              {t("photoRemove")}
            </button>
          )}
        </div>
        <input ref={fileInput} type="file" accept="image/*" onChange={pickFile} className="hidden" />
      </div>

      {/* Gender */}
      {genderKnown ? (
        <input type="hidden" name="gender" value={gender} />
      ) : (
        <fieldset>
          <legend className="mb-2 font-medium">{t("gender")}</legend>
          <div className="grid grid-cols-2 gap-3">
            {(["male", "female"] as const).map((g) => (
              <label
                key={g}
                className={`flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 text-lg font-semibold ${
                  gender === g ? "border-leaf bg-leaf-soft text-leaf" : "border-sand bg-white"
                }`}
              >
                <input
                  type="radio"
                  name="gender"
                  value={g}
                  checked={gender === g}
                  onChange={() => setGender(g)}
                  className="sr-only"
                />
                {t(g)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <Field label={t("firstName")}>
        <input
          name="first_name"
          required
          maxLength={80}
          defaultValue={person?.first_name ?? defaults?.first_name ?? ""}
          className="field"
          autoComplete="off"
        />
      </Field>
      <Field label={t("lastName")}>
        <input
          name="last_name"
          maxLength={80}
          defaultValue={person?.last_name ?? defaults?.last_name ?? ""}
          className="field"
          autoComplete="off"
        />
      </Field>
      <DateField prefix="birth" label={t("birthDate")} initial={birth} />

      {children}

      {compact ? (
        <details className="group rounded-3xl border-2 border-sand bg-white/60">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-5 text-lg font-semibold text-leaf">
            {t("moreDetails")}
            <span aria-hidden className="transition group-open:rotate-180">▾</span>
          </summary>
          <div className="flex flex-col gap-5 px-4 pb-5">{details}</div>
        </details>
      ) : (
        details
      )}

      {error && (
        <p role="alert" className="rounded-2xl bg-clay/10 px-4 py-3 text-clay">
          {te.has(error) ? te(error) : te("failed")}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary sticky bottom-4 shadow-lg">
        {pending && <Spinner />}
        {submitLabel}
      </button>
    </form>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-sm text-muted">{hint}</span>}
    </label>
  );
}

function DateField({ prefix, label, initial }: { prefix: string; label: string; initial: ReturnType<typeof dateParts> }) {
  const t = useTranslations("person");
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-medium">{label}</legend>
      <div className="grid grid-cols-[1fr_1.6fr_1.3fr] gap-2">
        <input
          name={`${prefix}_day`}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={2}
          placeholder={t("day")}
          aria-label={t("day")}
          defaultValue={initial.day}
          className="field px-3 text-center"
        />
        <select
          name={`${prefix}_month`}
          aria-label={t("month")}
          defaultValue={initial.month}
          className="field px-2"
        >
          <option value="">{t("month")}</option>
          {MONTHS.map((m) => (
            <option key={m} value={m}>
              {t(`months.${m}`)}
            </option>
          ))}
        </select>
        <input
          name={`${prefix}_year`}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          placeholder={t("year")}
          aria-label={t("year")}
          defaultValue={initial.year}
          className="field px-3 text-center"
        />
      </div>
      <span className="text-sm text-muted">{t("dateHint")}</span>
    </fieldset>
  );
}
