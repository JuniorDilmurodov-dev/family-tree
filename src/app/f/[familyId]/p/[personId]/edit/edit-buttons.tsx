"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/submit-button";
import { deletePerson, removeLink } from "../../../tree-actions";

export function RemoveLinkButton({ familyId, relationshipId }: { familyId: string; relationshipId: string }) {
  const t = useTranslations("person");
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!sure) return setSure(true);
        start(async () => {
          await removeLink(familyId, relationshipId);
          router.refresh();
        });
      }}
      className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${
        sure ? "bg-clay text-white" : "bg-sand/60 text-muted"
      }`}
    >
      {pending ? <Spinner /> : sure ? t("removeLinkSure") : t("removeLink")}
    </button>
  );
}

export function DeletePersonButton({ familyId, personId, name }: { familyId: string; personId: string; name: string }) {
  const t = useTranslations("person");
  const te = useTranslations("errors");
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2 border-t border-sand pt-6">
      {sure && <p className="text-center text-clay">{t("deleteWarning", { name })}</p>}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!sure) return setSure(true);
          start(async () => {
            const r = await deletePerson(familyId, personId);
            if (r?.error) setError(r.error);
          });
        }}
        className={sure ? "btn bg-clay text-white" : "btn-ghost text-clay"}
      >
        {pending && <Spinner />}
        {sure ? t("deleteSure") : t("delete", { name })}
      </button>
      {error && <p role="alert" className="text-center text-clay">{te.has(error) ? te(error) : te("failed")}</p>}
    </div>
  );
}
