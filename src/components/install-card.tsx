"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type State = "hidden" | "button" | "iphone" | "done";

declare global {
  interface Window {
    __installPrompt?: InstallPrompt | null;
  }
}

const DISMISS_KEY = "ft_install_dismissed";
const DISMISS_DAYS = 14;

function isInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isApple() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function dismissedRecently() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/** The iPhone "Share" icon: a square with an arrow going up. */
function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline size-6 align-[-5px] text-[#007aff]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" />
    </svg>
  );
}

/** The iPhone "Add to Home Screen" icon: a plus in a rounded square. */
function AddIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline size-6 align-[-5px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

/** "Put the app on your phone": one button on Android, a short guide on iPhone. */
export function InstallCard() {
  const t = useTranslations("install");
  const [state, setState] = useState<State>("hidden");

  useEffect(() => {
    if (isInstalled() || dismissedRecently()) return;
    const ready = () => setState(window.__installPrompt ? "button" : isApple() ? "iphone" : "hidden");
    ready();
    const installed = () => setState("done");
    window.addEventListener("installprompt-ready", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("installprompt-ready", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  async function install() {
    const prompt = window.__installPrompt;
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    window.__installPrompt = null;
    setState(outcome === "accepted" ? "done" : "hidden");
  }

  function notNow() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setState("hidden");
  }

  if (state === "hidden") return null;

  if (state === "done") {
    return (
      <section className="card flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon.svg" alt="" width={48} height={48} className="rounded-xl" />
        <div className="flex flex-col">
          <h2 className="text-lg font-bold">{t("doneTitle")}</h2>
          <p className="text-muted">{t("doneText")}</p>
        </div>
      </section>
    );
  }

  return (
    <section className="card flex flex-col gap-4 bg-leaf-soft ring-leaf/20">
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon.svg" alt="" width={56} height={56} className="rounded-2xl shadow-sm" />
        <div className="flex flex-1 flex-col">
          <h2 className="text-lg font-bold">{t("title")}</h2>
          <p className="text-muted">{t("text")}</p>
        </div>
      </div>

      {state === "button" ? (
        <button type="button" onClick={install} className="btn-primary">
          {t("button")}
        </button>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {[
            t.rich("step1", { icon: () => <ShareIcon />, b: (c) => <b>{c}</b> }),
            t.rich("step2", { icon: () => <AddIcon />, b: (c) => <b>{c}</b> }),
            t.rich("step3", { b: (c) => <b>{c}</b> }),
          ].map((step, i) => (
            <li key={i} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-3 text-[17px] leading-snug">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-leaf font-bold text-white">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}

      <button type="button" onClick={notNow} className="min-h-11 self-center px-4 text-sm font-medium text-muted underline">
        {t("notNow")}
      </button>
    </section>
  );
}
