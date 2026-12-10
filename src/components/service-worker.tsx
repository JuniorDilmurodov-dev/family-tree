"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Sends a message to the service worker, if one is running this page. */
export function tellServiceWorker(message: Record<string, unknown>) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage(message)).catch(() => {});
}

/**
 * Registers the service worker, and asks it to keep a copy of each page you
 * open inside the app, so the page still opens without internet later.
 */
export function ServiceWorker() {
  const pathname = usePathname();

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!navigator.onLine) return;
    // Wait a moment so saving never slows down the page you just opened.
    const timer = setTimeout(() => tellServiceWorker({ type: "save-page", url: window.location.href }), 2500);
    return () => clearTimeout(timer);
  }, [pathname]);

  return null;
}

/** Saves the main family pages ahead of time, so they open offline even if not visited yet. */
export function SaveFamilyForOffline({ familyId }: { familyId: string }) {
  useEffect(() => {
    if (!navigator.onLine) return;
    const base = `/f/${familyId}`;
    const urls = ["/", base, `${base}/tree`, `${base}/people`, `${base}/memorial`, `${base}/moments`];
    const timer = setTimeout(() => tellServiceWorker({ type: "warm", urls }), 5000);
    return () => clearTimeout(timer);
  }, [familyId]);
  return null;
}
