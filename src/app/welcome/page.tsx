import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader, Page, SignOutButton } from "@/components/app-header";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { NameForm } from "./name-form";

export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  const next = safeNext((await searchParams).next);
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);

  const t = await getTranslations("welcome");
  return (
    <>
      <AppHeader />
      <Page>
        <div className="pt-4">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("hint")}</p>
        </div>
        <NameForm next={next} initial={user.displayName ?? user.providerName ?? ""} />
        <SignOutButton />
      </Page>
    </>
  );
}
