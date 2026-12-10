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
    // Phones: no photo, a warm cream-to-green background with a small tree.
    // lg+: the tree photo fills the first screen (behind the header too) and
    // the text sits on the bright sky on the left.
    <div className="relative isolate flex min-h-svh flex-col bg-[linear-gradient(to_bottom,var(--color-cream)_0%,var(--color-cream)_30%,#d6e9dd_100%)] lg:bg-none">
      <picture className="absolute inset-0 -z-20 hidden lg:block">
        {/* Phones get an empty pixel, so they never download the photo. */}
        <source media="(max-width: 1023px)" srcSet="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />
        <img
          src="/landing/hero-wide.webp"
          alt=""
          width={1600}
          height={901}
          fetchPriority="high"
          className="h-full w-full object-cover object-[right_bottom]"
        />
      </picture>
      {/* Keeps the text readable where the leaves reach into it. */}
      <div aria-hidden className="absolute inset-y-0 left-0 -z-10 hidden w-3/4 bg-gradient-to-r from-cream via-cream/75 to-transparent lg:block" />
      <AppHeader wide />
      {!isSupabaseConfigured && (
        <div className="mx-auto w-full max-w-xl px-4 pt-4"><SetupNotice /></div>
      )}
      <section className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] lg:max-w-6xl lg:justify-center lg:px-8 lg:py-10">
        <div className="flex flex-col gap-5 lg:max-w-lg">
          <div className="flex flex-col items-center gap-4 text-center lg:items-start lg:text-left">
            <span aria-hidden className="grid size-20 place-items-center rounded-3xl bg-leaf-soft text-5xl shadow-sm ring-1 ring-leaf/10 lg:hidden">🌳</span>
            <h1 className="text-3xl font-bold leading-tight text-leaf-dark lg:text-5xl">{t("title")}</h1>
            <p className="text-lg text-ink">{t("subtitle")}</p>
          </div>
          <ul className="card flex flex-col gap-4 text-lg lg:bg-white/90">
            <li className="flex gap-3"><span aria-hidden>🌳</span>{t("featureTree")}</li>
            <li className="flex gap-3"><span aria-hidden>📸</span>{t("featureMemories")}</li>
            <li className="flex gap-3"><span aria-hidden>🎂</span>{t("featureBirthdays")}</li>
          </ul>
          <Link href="/login" className="btn-primary shadow-sm">{t("start")}</Link>
          <p className="text-center text-sm text-muted lg:text-left lg:text-ink">{t("haveInvite")}</p>
        </div>
      </section>
    </div>
  );
}
