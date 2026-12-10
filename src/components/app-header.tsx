import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { signOut } from "@/app/actions";
import { LanguageSwitcher } from "./language-switcher";

export async function AppHeader({ wide = false }: { wide?: boolean } = {}) {
  const t = await getTranslations("common");
  return (
    <header className={`mx-auto flex w-full max-w-xl ${wide ? "lg:max-w-6xl lg:px-8" : ""} items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2`}>
      <Link href="/" className="flex items-center gap-2 font-bold text-leaf">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon.svg" alt="" width={32} height={32} className="rounded-lg" />
        <span className="text-lg whitespace-nowrap">{t("appName")}</span>
      </Link>
      <div className="flex items-center gap-2">
        <LanguageSwitcher />
      </div>
    </header>
  );
}

export function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
      {children}
    </main>
  );
}

export async function SignOutButton() {
  const t = await getTranslations("common");
  return (
    <form action={signOut} className="mt-auto pt-6 text-center">
      <button type="submit" className="min-h-11 px-4 text-sm font-medium text-muted underline hover:text-ink">
        {t("signOut")}
      </button>
    </form>
  );
}
