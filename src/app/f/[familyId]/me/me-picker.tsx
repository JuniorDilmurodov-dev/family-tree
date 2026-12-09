"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ClaimButton } from "../claim-button";

type Candidate = { id: string; name: string; years: string; initials: string; thumb: string | null };

export function MePicker({ familyId, people }: { familyId: string; people: Candidate[] }) {
  const t = useTranslations("me");
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-bold">{t("pick")}</h2>
      {people.length > 8 && (
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className="field" />
      )}
      <ul className="flex flex-col gap-1">
        {shown.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setPicked(p.id === picked ? null : p.id)}
              className={`flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-1 text-left ${
                picked === p.id ? "bg-leaf-soft ring-2 ring-leaf" : "hover:bg-cream"
              }`}
            >
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-sand font-bold text-ink/70">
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
              <div className="mt-2 flex flex-col gap-2">
                <ClaimButton familyId={familyId} personId={p.id} label={t("yesMe", { name: p.name })} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
