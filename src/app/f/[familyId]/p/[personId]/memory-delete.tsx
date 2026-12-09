"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/submit-button";
import { deleteMemory } from "./memory-actions";

/** Delete takes two taps, so a memory is not lost by accident. */
export function MemoryDelete({ familyId, personId, memoryId }: { familyId: string; personId: string; memoryId: string }) {
  const t = useTranslations("memorial");
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="min-h-11 px-2 text-sm font-medium text-muted underline">
        {t("delete")}
      </button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => deleteMemory(familyId, personId, memoryId))}
        className="flex min-h-11 items-center gap-2 rounded-full bg-clay px-4 text-sm font-semibold text-white"
      >
        {pending && <Spinner />}
        {t("deleteYes")}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="min-h-11 px-3 text-sm font-medium text-muted">
        {t("deleteNo")}
      </button>
    </span>
  );
}
