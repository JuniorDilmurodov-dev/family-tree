"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { setLocale } from "@/app/actions";
import { localeNames, locales } from "@/i18n/config";

const short = { uz: "UZ", ru: "RU", en: "EN" } as const;

export function LanguageSwitcher() {
  const current = useLocale();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex rounded-full bg-sand/70 p-1" aria-busy={pending}>
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          title={localeNames[locale]}
          aria-pressed={current === locale}
          onClick={() => startTransition(() => setLocale(locale))}
          className={`min-h-9 min-w-11 rounded-full px-2 text-sm font-semibold transition ${
            current === locale ? "bg-white text-leaf shadow-sm" : "text-muted"
          }`}
        >
          {short[locale]}
        </button>
      ))}
    </div>
  );
}
