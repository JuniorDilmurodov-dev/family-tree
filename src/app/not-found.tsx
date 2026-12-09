import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Page } from "@/components/app-header";

export default async function NotFound() {
  const t = await getTranslations("join");
  return (
    <Page>
      <div className="card mt-10 flex flex-col gap-4 text-center">
        <div className="text-5xl" aria-hidden>🍂</div>
        <h1 className="text-2xl font-bold">404</h1>
        <Link href="/" className="btn-secondary">{t("goHome")}</Link>
      </div>
    </Page>
  );
}
