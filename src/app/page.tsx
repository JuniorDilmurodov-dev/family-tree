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
    // Phones: text, then the tree, then the rest. lg+: the photo fills the
    // whole first screen (behind the header too) and the text sits on the
    // bright sky on the left.
    <div className="relative isolate flex flex-1 flex-col lg:min-h-svh">
      <AppHeader wide />
      {!isSupabaseConfigured && (
        <div className="mx-auto w-full max-w-xl px-4 pt-4"><SetupNotice /></div>
      )}
      <section className="relative flex flex-1 flex-col lg:static lg:justify-center lg:py-10">
        <picture className="order-2 mt-2 block lg:absolute lg:inset-0 lg:-z-10 lg:mt-0">
          <source media="(min-width: 1024px)" srcSet="/landing/hero-wide.webp" />
          <img
            src="/landing/hero-mobile.webp"
            alt=""
            width={900}
            height={855}
            fetchPriority="high"
            className="block h-auto w-full [mask-image:linear-gradient(to_bottom,transparent,#000_22%,#000_80%,transparent)] lg:h-full lg:object-cover lg:object-[right_bottom] lg:[mask-image:none]"
          />
        </picture>
        {/* Keeps the text readable where the leaves reach into it on narrower desktops. */}
        <div aria-hidden className="absolute inset-y-0 left-0 -z-10 hidden w-3/4 bg-gradient-to-r from-cream via-cream/75 to-transparent lg:block" />
        <div className="order-1 mx-auto w-full max-w-xl px-4 pt-6 lg:max-w-6xl lg:px-8 lg:pt-0">
          <div className="flex flex-col gap-4 text-center lg:max-w-lg lg:text-left">
            <h1 className="text-3xl font-bold leading-tight text-leaf-dark lg:text-5xl">{t("title")}</h1>
            <p className="text-lg text-ink">{t("subtitle")}</p>
          </div>
        </div>
        <div className="order-3 mx-auto w-full max-w-xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))] lg:mt-0 lg:max-w-6xl lg:px-8 lg:pt-6 lg:pb-0">
          <div className="flex flex-col gap-5 lg:max-w-lg">
            <ul className="card flex flex-col gap-4 text-lg lg:bg-white/90">
              <li className="flex gap-3"><span aria-hidden>🌳</span>{t("featureTree")}</li>
              <li className="flex gap-3"><span aria-hidden>📸</span>{t("featureMemories")}</li>
              <li className="flex gap-3"><span aria-hidden>🎂</span>{t("featureBirthdays")}</li>
            </ul>
            <Link href="/login" className="btn-primary">{t("start")}</Link>
            <p className="text-center text-sm text-muted lg:text-left lg:text-ink">{t("haveInvite")}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
