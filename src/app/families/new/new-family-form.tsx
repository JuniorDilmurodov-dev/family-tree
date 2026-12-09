"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { createFamily } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";

export function NewFamilyForm() {
  const t = useTranslations("newFamily");
  const tc = useTranslations("common");
  const [state, action] = useActionState(createFamily, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="font-medium">{t("nameLabel")}</span>
        <input name="name" required autoFocus maxLength={80} placeholder={t("namePlaceholder")} className="field" />
      </label>
      {state?.error && <p role="alert" className="text-clay">{tc("somethingWrong")}</p>}
      <SubmitButton>{t("create")}</SubmitButton>
    </form>
  );
}
