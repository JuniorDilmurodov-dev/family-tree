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
  profiles: { display_name: string | null } | null;
};

export default async function FamilyPage({ params }: PageProps<"/f/[familyId]">) {
  const { familyId } = await params;
  const user = await requireUser(`/f/${familyId}`);
  const supabase = await createClient();

  // RLS returns nothing unless the user is a member, so a stranger gets a 404.
  const { data: family } = await supabase
    .from("families")
    .select("id, name")
    .eq("id", familyId)
    .maybeSingle();
  if (!family) notFound();

  const [{ data: membersRaw }, { data: token }] = await Promise.all([
    supabase
      .from("family_members")
      .select("user_id, role, profiles(display_name)")
      .eq("family_id", familyId)
      .order("joined_at"),
    supabase.rpc("get_or_create_invite", { fid: familyId }),
  ]);
  const members = (membersRaw ?? []) as unknown as Member[];
  const me = members.find((m) => m.user_id === user.id);
  const isAdmin = me?.role === "owner" || me?.role === "admin";

  const t = await getTranslations("family");
  const th = await getTranslations("home");

  return (
    <>
      <AppHeader />
      <Page>
        <h1 className="pt-2 text-3xl font-bold leading-tight">{family.name}</h1>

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
              ["🌳", t("soonTree")],
              ["📅", t("soonCalendar")],
              ["🎂", t("soonBirthdays")],
              ["🎙️", t("soonAskGrandpa")],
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
