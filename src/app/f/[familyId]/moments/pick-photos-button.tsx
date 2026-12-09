"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { setPickedFiles } from "./picked-files";

/**
 * "Add a moment": opens the photo picker straight away, then goes to the
 * new-moment page with the photos already uploading. Saves a tap.
 */
export function PickPhotosButton({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!files.length) return;
          setPickedFiles(files);
          router.push(href);
        }}
      />
      <button type="button" onClick={() => input.current?.click()} className={className}>
        {children}
      </button>
    </>
  );
}
