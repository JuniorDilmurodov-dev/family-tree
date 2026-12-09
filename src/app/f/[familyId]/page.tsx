import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader, Page, SignOutButton } from "@/components/app-header";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InviteCard } from "./invite-card";

type Member = {
  user_id: string;
  role: "owner" | "admin" | "member";
  person_id: string | null;
  profiles: { display_name: string | null } | null;
};

export default async function FamilyPage({ params }: PageProps<"/f/[familyId]">) {
  const { familyId } = await params;
  const supabase = await createClient();

  // All at once. RLS returns nothing unless the user is a member, so a stranger gets a 404.
  const [user, { data: family }, { data: membersRaw }, { data: token }, { count: peopleCount }, { count: momentCount }] = await Promise.all([
    requireUser(`/f/${familyId}`),
    supabase.from("families").select("id, name").eq("id", familyId).maybeSingle(),
    supabase
      .from("family_members")
      .select("user_id, role, person_id, profiles(display_name)")
      .eq("family_id", familyId)
      .order("joined_at"),
    supabase.rpc("get_or_create_invite", { fid: familyId }),
    supabase.from("persons").select("id", { count: "exact", head: true }).eq("family_id", familyId),
    supabase.from("moments").select("id", { count: "exact", head: true }).eq("family_id", familyId),
  ]);
  if (!family) notFound();
  const members = (membersRaw ?? []) as unknown as Member[];
  const me = members.find((m) => m.user_id === user.id);
  const isAdmin = me?.role === "owner" || me?.role === "admin";

  const t = await getTranslations("family");
  const th = await getTranslations("home");
  const tt = await getTranslations("tree");
  const tm = await getTranslations("moments");

  return (
    <>
      <AppHeader />
      <Page>
        <h1 className="pt-2 text-3xl font-bold leading-tight">{family.name}</h1>

        <Link
          href={`/f/${family.id}/tree`}
          className="card flex items-center gap-4 bg-leaf text-white ring-leaf hover:bg-leaf-dark"
        >
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white/15 text-4xl" aria-hidden>
            🌳
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-xl font-bold">{tt("open")}</span>
            <span className="text-white/80">{tt("peopleCount", { count: peopleCount ?? 0 })}</span>
          </span>
          <span aria-hidden className="text-2xl">→</span>
        </Link>

        <Link href={`/f/${family.id}/moments`} className="card flex items-center gap-4 hover:ring-leaf">
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-leaf-soft text-4xl" aria-hidden>
            📅
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-xl font-bold">{tm("openCard")}</span>
            <span className="text-muted">{momentCount ? tm("count", { count: momentCount }) : tm("openCardText")}</span>
          </span>
          <span aria-hidden className="text-2xl text-leaf">→</span>
        </Link>

        {me && !me.person_id && (
          <Link href={`/f/${family.id}/me`} className="card flex items-center gap-3 bg-leaf-soft ring-leaf/20">
            <span className="text-3xl" aria-hidden>👋</span>
            <span className="flex flex-1 flex-col">
              <span className="text-lg font-bold">{tt("whoAreYou")}</span>
              <span className="text-muted">{tt("whoAreYouText")}</span>
            </span>
          </Link>
        )}

        {token && <InviteCard token={token as string} familyId={family.id} familyName={family.name} canReset={isAdmin} />}

        <section className="card">
          <h2 className="mb-3 text-lg font-bold">{t("members", { count: members.length })}</h2>
          <ul className="flex flex-col gap-3">
            {members.map((m) => {
              const name = m.profiles?.display_name ?? "…";
              return (
                <li key={m.user_id} className="flex items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-leaf-soft text-lg font-bold text-leaf">
                    {name.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex-1 text-lg">
                    {name}
                    {m.user_id === user.id && <span className="text-muted"> ({t("you")})</span>}
                  </span>
                  {m.role !== "member" && (
                    <span className="rounded-full bg-sand px-3 py-1 text-xs font-semibold text-muted">
                      {m.role === "owner" ? t("owner") : t("admin")}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold text-muted">{t("soonTitle")}</h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["🎂", t("soonBirthdays")],
              ["🎙️", t("soonAskGrandpa")],
              ["🕯️", t("soonMemorial")],
            ].map(([icon, label]) => (
              <div key={label} className="flex flex-col gap-2 rounded-3xl border-2 border-dashed border-sand p-4 text-muted">
                <span className="text-3xl" aria-hidden>{icon}</span>
                <span className="font-semibold">{label}</span>
              </div>
            ))}
          </div>
        </section>

        <Link href="/families/new" className="btn-ghost">+ {th("create")}</Link>
        <SignOutButton />
      </Page>
    </>
  );
}
