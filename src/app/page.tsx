import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader, Page, SignOutButton } from "@/components/app-header";
import { SetupNotice } from "@/components/setup-notice";
import { getCurrentUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export default async function HomePage() {
  const user = isSupabaseConfigured ? await getCurrentUser() : null;
  if (!user) return <Landing />;
  if (!user.displayName) redirect("/welcome?next=/");

  const supabase = await createClient();
  const { data: memberships } = await supabase
    .from("family_members")
    .select("family_id, families(name)")
    .eq("user_id", user.id)
    .order("joined_at");

  const families = (memberships ?? []).map((m) => ({
    id: m.family_id as string,
    name: (m.families as unknown as { name: string } | null)?.name ?? "",
  }));

  // Most people belong to one family: take them straight there.
  if (families.length === 1) redirect(`/f/${families[0].id}`);

  const t = await getTranslations("home");
  return (
    <>
      <AppHeader />
      <Page>
        {families.length === 0 ? (
          <div className="card flex flex-col gap-4 text-center">
            <div className="text-5xl" aria-hidden>🌳</div>
            <h1 className="text-2xl font-bold">{t("emptyTitle")}</h1>
            <p className="text-muted">{t("emptyText")}</p>
            <Link href="/families/new" className="btn-primary">{t("create")}</Link>
            <p className="text-sm text-muted">{t("inviteHint")}</p>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold">{t("title")}</h1>
            <ul className="flex flex-col gap-3">
              {families.map((f) => (
                <li key={f.id}>
                  <Link href={`/f/${f.id}`} className="card flex items-center gap-4 text-lg font-semibold hover:ring-leaf">
                    <span className="grid size-12 place-items-center rounded-2xl bg-leaf-soft text-2xl" aria-hidden>🌳</span>
                    {f.name}
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/families/new" className="btn-secondary">{t("create")}</Link>
          </>
        )}
        <SignOutButton />
      </Page>
    </>
  );
}

async function Landing() {
  const t = await getTranslations("landing");
  return (
    <>
      <AppHeader />
      <Page>
        {!isSupabaseConfigured && <SetupNotice />}
        <section className="flex flex-col gap-4 pt-6 text-center">
          <div className="text-6xl" aria-hidden>🌳</div>
          <h1 className="text-3xl font-bold leading-tight">{t("title")}</h1>
          <p className="text-lg text-muted">{t("subtitle")}</p>
        </section>
        <ul className="card flex flex-col gap-4 text-lg">
          <li className="flex gap-3"><span aria-hidden>👨‍👩‍👧‍👦</span>{t("featureTree")}</li>
          <li className="flex gap-3"><span aria-hidden>📸</span>{t("featureMemories")}</li>
          <li className="flex gap-3"><span aria-hidden>🎂</span>{t("featureBirthdays")}</li>
        </ul>
        <Link href="/login" className="btn-primary">{t("start")}</Link>
        <p className="text-center text-sm text-muted">{t("haveInvite")}</p>
      </Page>
    </>
  );
}
