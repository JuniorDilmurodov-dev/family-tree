"use client";

import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocale } from "@/app/actions";
import { LOCALE_COOKIE, localeNames, locales } from "@/i18n/config";

const short = { uz: "UZ", ru: "RU", en: "EN" } as const;

export function LanguageSwitcher() {
  const current = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex rounded-full bg-sand/90 p-1 shadow-sm backdrop-blur" aria-busy={pending}>
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          title={localeNames[locale]}
          aria-pressed={current === locale}
          onClick={() =>
            startTransition(async () => {
              // Set the cookie here too, so the language changes even if saving it on the server fails.
              document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
              try {
                await setLocale(locale);
              } catch {
                // The screen still switches; the profile keeps its old language.
              }
              router.refresh();
            })
          }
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
