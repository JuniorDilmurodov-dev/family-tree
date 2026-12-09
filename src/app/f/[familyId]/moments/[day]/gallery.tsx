"use client";

import { useEffect, useRef, useState } from "react";

type Photo = { id: string; thumb: string | null; full: string | null };

/** Small squares; tap one to see it big, swipe or use the arrows for the next. */
export function Gallery({ photos, closeLabel }: { photos: Photo[]; closeLabel: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const touchX = useRef<number | null>(null);
  const count = photos.length;

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : (i + 1) % count));
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : (i - 1 + count) % count));
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, count]);

  const cols = count === 1 ? "grid-cols-1" : count === 2 || count === 4 ? "grid-cols-2" : "grid-cols-3";
  const current = open === null ? null : photos[open];

  return (
    <>
      <div className={`grid gap-1.5 ${cols}`}>
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpen(i)}
            className={`overflow-hidden rounded-2xl bg-sand ${count === 1 ? "" : "aspect-square"}`}
          >
            {/* One photo: show it whole and big. More: small squares. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={(count === 1 ? p.full : p.thumb) ?? p.thumb ?? ""}
              alt=""
              loading="lazy"
              className={count === 1 ? "max-h-[70vh] w-full object-contain" : "size-full object-cover"}
            />
          </button>
        ))}
      </div>

      {current && open !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col bg-black"
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 50 && count > 1) setOpen((open + (dx < 0 ? 1 : -1) + count) % count);
          }}
        >
          <div className="flex items-center justify-between px-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white">
            <span className="px-3 text-lg">{count > 1 ? `${open + 1} / ${count}` : ""}</span>
            <button
              type="button"
              onClick={() => setOpen(null)}
              aria-label={closeLabel}
              className="grid size-14 place-items-center rounded-full text-4xl"
            >
              ×
            </button>
          </div>
          <div className="relative flex flex-1 items-center justify-center overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={current.id}
              src={current.full ?? current.thumb ?? ""}
              alt=""
              className="max-h-full max-w-full object-contain"
            />
            {count > 1 && (
              <>
                <button
                  type="button"
                  aria-label="‹"
                  onClick={() => setOpen((open - 1 + count) % count)}
                  className="absolute top-1/2 left-2 grid size-14 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-3xl text-white"
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-label="›"
                  onClick={() => setOpen((open + 1) % count)}
                  className="absolute top-1/2 right-2 grid size-14 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-3xl text-white"
                >
                  ›
                </button>
              </>
            )}
          </div>
          <div className="pb-[max(1rem,env(safe-area-inset-bottom))]" />
        </div>
      )}
    </>
  );
}
