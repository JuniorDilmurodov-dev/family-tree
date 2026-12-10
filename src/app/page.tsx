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
  const features = (
    <ul className="card flex flex-col gap-4 text-lg lg:bg-white/90">
      <li className="flex gap-3"><span aria-hidden>🌳</span>{t("featureTree")}</li>
      <li className="flex gap-3"><span aria-hidden>📸</span>{t("featureMemories")}</li>
      <li className="flex gap-3"><span aria-hidden>🎂</span>{t("featureBirthdays")}</li>
    </ul>
  );
  return (
    <>
      {/* The photo fills the first screen behind everything, header included.
          Phones: headline on the sky at the top, button over the grass at the
          bottom, the tree in between; the benefits follow below the photo.
          lg+: all the text sits on the bright sky on the left. */}
      <div className="relative isolate flex min-h-svh flex-col">
        <picture className="absolute inset-0 -z-20">
          <source media="(min-width: 1024px)" srcSet="/landing/hero-wide.webp" />
          <img
            src="/landing/hero-mobile.webp"
            alt=""
            width={900}
            height={855}
            fetchPriority="high"
            className="h-full w-full object-cover object-[55%_bottom] lg:object-[right_bottom]"
          />
        </picture>
        {/* Soft cream washes so the text stays readable on the photo. */}
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[58%] bg-gradient-to-b from-cream via-cream/85 to-transparent lg:hidden" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-1/3 bg-gradient-to-t from-cream via-cream/70 to-transparent lg:hidden" />
        <div aria-hidden className="absolute inset-y-0 left-0 -z-10 hidden w-3/4 bg-gradient-to-r from-cream via-cream/75 to-transparent lg:block" />
        <AppHeader wide />
        {!isSupabaseConfigured && (
          <div className="mx-auto w-full max-w-xl px-4 pt-4"><SetupNotice /></div>
        )}
        <section className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:max-w-6xl lg:justify-center lg:px-8 lg:py-10">
          <div className="flex flex-1 flex-col gap-5 lg:max-w-lg lg:flex-none">
            <div className="flex flex-col gap-4 text-center lg:text-left">
              <h1 className="text-3xl font-bold leading-tight text-leaf-dark lg:text-5xl">{t("title")}</h1>
              <p className="text-lg text-ink">{t("subtitle")}</p>
            </div>
            <div className="hidden lg:block">{features}</div>
            <div className="mt-auto flex flex-col gap-4 lg:mt-0">
              <Link href="/login" className="btn-primary shadow-lg">{t("start")}</Link>
              <p className="text-center text-sm text-ink lg:text-left">{t("haveInvite")}</p>
            </div>
          </div>
        </section>
      </div>
      <div className="mx-auto w-full max-w-xl px-4 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] lg:hidden">
        {features}
      </div>
    </>
  );
}
