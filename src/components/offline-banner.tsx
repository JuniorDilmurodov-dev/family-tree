"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

const SHOW_MS = 7000;

/**
 * A calm note at the bottom of the screen when the phone has no internet.
 * It hides by itself after a few seconds (or on tap), so it never covers buttons for long.
 */
export function OfflineBanner() {
  const t = useTranslations("offline");
  const offline = useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false,
  );
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!offline) return;
    const timer = setTimeout(() => setHidden(true), SHOW_MS);
    return () => {
      clearTimeout(timer);
      setHidden(false);
    };
  }, [offline]);

  if (!offline || hidden) return null;
  return (
    <div
      role="status"
      onClick={() => setHidden(true)}
      className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <p className="max-w-md rounded-2xl bg-ink/90 px-4 py-2.5 text-center text-[15px] font-medium text-cream shadow-lg">
        {t("banner")}
      </p>
    </div>
  );
}
