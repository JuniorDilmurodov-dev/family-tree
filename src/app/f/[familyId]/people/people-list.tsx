"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

type Row = { id: string; name: string; years: string; initials: string; thumb: string | null; isMe: boolean };

export function PeopleList({ familyId, people }: { familyId: string; people: Row[] }) {
  const t = useTranslations("tree");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;
  return (
    <>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className="field" />
      <ul className="card flex flex-col gap-1 p-2">
        {shown.map((p) => (
          <li key={p.id}>
            <Link href={`/f/${familyId}/p/${p.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl px-2 py-1 hover:bg-cream">
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-leaf-soft font-bold text-leaf">
                {p.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.thumb} alt="" className="size-full object-cover" />
                ) : (
                  p.initials
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-lg font-semibold">
                  {p.name}
                  {p.isMe && <span className="font-normal text-muted"> ({t("me")})</span>}
                </span>
                {p.years && <span className="text-sm text-muted">{p.years}</span>}
              </span>
              <span aria-hidden className="text-muted">›</span>
            </Link>
          </li>
        ))}
        {!shown.length && <li className="p-4 text-center text-muted">{t("nobodyFound")}</li>}
      </ul>
    </>
  );
}
