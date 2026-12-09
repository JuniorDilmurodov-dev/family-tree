"use client";

import { useState } from "react";
import type { TagPerson } from "@/app/f/[familyId]/moments/moment-editor";

/** Big name chips to pick people from the tree (search appears for big families). */
export function PeoplePicker({
  people,
  selected,
  onToggle,
  meLabel,
  searchLabel,
  emptyLabel,
}: {
  people: TagPerson[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  meLabel: string;
  searchLabel: string;
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;
  return (
    <div className="flex flex-col gap-3">
      {people.length > 12 && (
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={searchLabel} className="field" />
      )}
      <div className="flex flex-wrap gap-2">
        {shown.map((p) => {
          const on = selected.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onToggle(p.id)}
              aria-pressed={on}
              className={`flex min-h-12 items-center gap-2 rounded-full py-1 pr-4 pl-1 text-base font-semibold ring-2 transition ${
                on ? "bg-leaf text-white ring-leaf" : "bg-white text-ink ring-sand"
              }`}
            >
              <span
                className={`grid size-10 shrink-0 place-items-center overflow-hidden rounded-full text-sm font-bold ${
                  on ? "bg-white/20" : "bg-leaf-soft text-leaf"
                }`}
              >
                {on && !p.thumb ? (
                  "✓"
                ) : p.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.thumb} alt="" className="size-full object-cover" />
                ) : (
                  p.initials
                )}
              </span>
              {p.name}
              {p.isMe && <span className={on ? "font-normal text-white/80" : "font-normal text-muted"}>({meLabel})</span>}
            </button>
          );
        })}
        {!people.length && <p className="text-muted">{emptyLabel}</p>}
      </div>
    </div>
  );
}
