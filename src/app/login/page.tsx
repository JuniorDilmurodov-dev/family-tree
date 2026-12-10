import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader, Page } from "@/components/app-header";
import { SetupNotice } from "@/components/setup-notice";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (isSupabaseConfigured && (await getCurrentUser())) redirect(next);

  const t = await getTranslations("login");
  return (
    <>
      <AppHeader />
      <Page>
        {!isSupabaseConfigured && <SetupNotice />}
        <div className="pt-4">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("subtitle")}</p>
        </div>
        <LoginForm next={next} failed={params.error !== undefined} />
      </Page>
    </>
  );
}
