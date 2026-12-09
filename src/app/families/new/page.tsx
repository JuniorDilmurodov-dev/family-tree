import { getTranslations } from "next-intl/server";
import { AppHeader, Page } from "@/components/app-header";
import { requireUser } from "@/lib/auth";
import { NewFamilyForm } from "./new-family-form";

export default async function NewFamilyPage() {
  await requireUser("/families/new");
  const t = await getTranslations("newFamily");
  return (
    <>
      <AppHeader />
      <Page>
        <div className="pt-4">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="mt-1 text-lg text-muted">{t("hint")}</p>
        </div>
        <NewFamilyForm />
      </Page>
    </>
  );
}
