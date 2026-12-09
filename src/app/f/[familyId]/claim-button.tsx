"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/submit-button";
import { claimPerson } from "./tree-actions";

export function ClaimButton({
  familyId,
  personId,
  label,
  className = "btn-primary",
}: {
  familyId: string;
  personId: string | null;
  label: string;
  className?: string;
}) {
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() =>
          start(async () => {
            const r = await claimPerson(familyId, personId);
            if (r?.error) setError(r.error);
          })
        }
      >
        {pending && <Spinner />}
        {label}
      </button>
      {error && (
        <p role="alert" className="text-clay">
          {te.has(error) ? te(error) : te("failed")}
        </p>
      )}
    </>
  );
}
