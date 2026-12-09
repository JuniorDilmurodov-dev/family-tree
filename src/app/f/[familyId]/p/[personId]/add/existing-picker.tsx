"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/submit-button";
import { linkExisting } from "../../../tree-actions";

type Candidate = { id: string; name: string; years: string; initials: string; thumb: string | null };

export function ExistingPicker({
  familyId,
  people,
  hidden,
}: {
  familyId: string;
  people: Candidate[];
  hidden: Record<string, string>;
}) {
  const t = useTranslations("add");
  const te = useTranslations("errors");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;

  function confirm(id: string) {
    const fd = new FormData();
    fd.set("family_id", familyId);
    fd.set("other", id);
    for (const [k, v] of Object.entries(hidden)) fd.set(k, v);
    setError(null);
    start(async () => {
      const r = await linkExisting(fd);
      if (r?.error) setError(r.error);
    });
  }

  return (
    <details className="group rounded-3xl bg-white shadow-sm ring-1 ring-sand">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-5 text-lg font-semibold text-leaf">
        {t("pickExisting")}
        <span aria-hidden className="transition group-open:rotate-180">▾</span>
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        {people.length > 6 && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            className="field"
          />
        )}
        <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">
          {shown.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setPicked(p.id === picked ? null : p.id)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-1 text-left ${
                  picked === p.id ? "bg-leaf-soft ring-2 ring-leaf" : "hover:bg-cream"
                }`}
              >
                <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-sand font-bold text-ink/70">
                  {p.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.thumb} alt="" className="size-full object-cover" />
                  ) : (
                    p.initials
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-lg font-semibold">{p.name}</span>
                  {p.years && <span className="text-sm text-muted">{p.years}</span>}
                </span>
              </button>
              {picked === p.id && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => confirm(p.id)}
                  className="btn-primary mt-2"
                >
                  {pending && <Spinner />}
                  {t("linkThis", { name: p.name })}
                </button>
              )}
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="text-clay">{te.has(error) ? te(error) : te("failed")}</p>}
      </div>
    </details>
  );
}
