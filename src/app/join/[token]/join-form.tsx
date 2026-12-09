"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { joinFamily } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";

export function JoinForm({ token }: { token: string }) {
  const t = useTranslations("join");
  const tc = useTranslations("common");
  const [state, action] = useActionState(joinFamily, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      {state?.error && <p role="alert" className="text-clay">{tc("somethingWrong")}</p>}
      <SubmitButton>{t("join")}</SubmitButton>
    </form>
  );
}
