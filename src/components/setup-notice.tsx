import { getTranslations } from "next-intl/server";

export async function SetupNotice() {
  const t = await getTranslations("setup");
  return (
    <div className="card border-l-4 border-clay">
      <h2 className="text-lg font-bold">{t("title")}</h2>
      <p className="mt-1 text-muted">{t("text")}</p>
    </div>
  );
}
