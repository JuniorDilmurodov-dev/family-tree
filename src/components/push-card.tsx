"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Spinner } from "./submit-button";

type State = "loading" | "unsupported" | "iphone" | "blocked" | "off" | "on" | "working" | "justOn" | "error";

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  // In development the service worker is not registered automatically.
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return navigator.serviceWorker.ready;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** "Remind me on this phone": turns web push on or off for this device. */
export function PushCard() {
  const t = useTranslations("reminders");
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      let next: State;
      if (!supported) {
        const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
        next = iphone ? "iphone" : "unsupported";
      } else if (Notification.permission === "denied") {
        next = "blocked";
      } else {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = await reg?.pushManager.getSubscription();
        next = sub && Notification.permission === "granted" ? "on" : "off";
      }
      if (!cancelled) setState(next);
    })().catch(() => !cancelled && setState("off"));
    return () => {
      cancelled = true;
    };
  }, []);

  async function turnOn() {
    setState("working");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const supabase = createClient();
      let { data: key } = await supabase.rpc("push_public_key");
      if (!key) {
        // The very first time: ask the server to make its push keys.
        await supabase.rpc("request_push_setup");
        for (let i = 0; i < 12 && !key; i++) {
          await wait(1500);
          ({ data: key } = await supabase.rpc("push_public_key"));
        }
        if (!key) throw new Error("no push key yet");
      }
      const reg = await registration();
      let sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key as string) });
      const json = sub.toJSON();
      const { error } = await supabase.rpc("save_push_subscription", {
        sub_endpoint: sub.endpoint,
        sub_p256dh: json.keys?.p256dh ?? "",
        sub_auth: json.keys?.auth ?? "",
      });
      if (error) throw error;
      setState("justOn");
    } catch (e) {
      console.error(e);
      setState("error");
    }
  }

  async function turnOff() {
    setState("working");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setState("error");
    }
  }

  if (state === "loading") return null;

  const on = state === "on" || state === "justOn";

  return (
    <section className={`card flex flex-col gap-3 ${on ? "" : "bg-leaf-soft ring-leaf/20"}`}>
      <div className="flex items-start gap-3">
        <span className="text-3xl" aria-hidden>
          {on ? "🔔" : "🔕"}
        </span>
        <div className="flex flex-1 flex-col">
          <h2 className="text-lg font-bold">{on ? t("onTitle") : t("title")}</h2>
          <p className="text-muted">
            {state === "justOn"
              ? t("justOn")
              : state === "on"
                ? t("onText")
                : state === "iphone"
                  ? t("iphone")
                  : state === "unsupported"
                    ? t("unsupported")
                    : state === "blocked"
                      ? t("blocked")
                      : state === "error"
                        ? t("error")
                        : t("text")}
          </p>
        </div>
      </div>
      {(state === "off" || state === "error" || state === "working") && (
        <button type="button" onClick={turnOn} disabled={state === "working"} className="btn-primary">
          {state === "working" && <Spinner />}
          {t("turnOn")}
        </button>
      )}
      {on && (
        <button type="button" onClick={turnOff} className="min-h-11 self-start px-1 text-sm font-medium text-muted underline">
          {t("turnOff")}
        </button>
      )}
    </section>
  );
}
