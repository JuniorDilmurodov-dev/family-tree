"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { saveName } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";

export function NameForm({ next, initial }: { next: string; initial: string }) {
  const t = useTranslations("welcome");
  const tc = useTranslations("common");
  const [state, action] = useActionState(saveName, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-2">
        <span className="font-medium">{t("nameLabel")}</span>
        <input
          name="name"
          required
          autoFocus
          maxLength={80}
          autoComplete="given-name"
          defaultValue={initial}
          placeholder={t("namePlaceholder")}
          className="field"
        />
      </label>
      {state?.error && <p role="alert" className="text-clay">{tc("somethingWrong")}</p>}
      <SubmitButton>{t("save")}</SubmitButton>
    </form>
  );
}
