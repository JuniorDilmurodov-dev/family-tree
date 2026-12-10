"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

const KEY = "ft_visitor";

/** A random id kept in this browser, so one person counts as one visitor. */
function visitorId(): string | null {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function device(): "phone" | "tablet" | "computer" {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "phone";
  return "computer";
}

/** The other site someone came from (host only), e.g. "t.me". */
function source(): string | null {
  try {
    if (!document.referrer) return null;
    const host = new URL(document.referrer).host;
    return host && host !== location.host ? host : null;
  } catch {
    return null;
  }
}

/** Counts each page opened, for the statistics page. Sends no personal data. */
export function VisitTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!isSupabaseConfigured || process.env.NODE_ENV !== "production") return;
    const id = visitorId();
    if (!id) return;
    const app = window.matchMedia("(display-mode: standalone)").matches;
    createClient()
      .rpc("log_visit", { p_path: pathname, p_visitor: id, p_device: device(), p_app: app, p_source: source() })
      .then(
        () => {},
        () => {},
      );
  }, [pathname]);
  return null;
}
