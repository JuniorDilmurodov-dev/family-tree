import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader, Page } from "@/components/app-header";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { JoinForm } from "./join-form";

type InviteInfo = {
  family_id: string;
  family_name: string;
  inviter_name: string | null;
  member_count: number;
  is_valid: boolean;
  already_member: boolean;
};

export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const here = `/join/${token}`;
  const user = await getCurrentUser();
  if (user && !user.displayName) redirect(`/welcome?next=${encodeURIComponent(here)}`);

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invite", { invite_token: token });
  const invite = (data as InviteInfo[] | null)?.[0];
  const t = await getTranslations("join");

  if (invite?.already_member) redirect(`/f/${invite.family_id}`);

  return (
    <>
      <AppHeader />
      <Page>
        {!invite || !invite.is_valid ? (
          <div className="card flex flex-col gap-4 text-center">
            <div className="text-5xl" aria-hidden>🔗</div>
            <h1 className="text-2xl font-bold">{t("invalidTitle")}</h1>
            <p className="text-muted">{t("invalidText")}</p>
            <Link href="/" className="btn-secondary">{t("goHome")}</Link>
          </div>
        ) : (
          <div className="card flex flex-col gap-4 text-center">
            <div className="text-6xl" aria-hidden>🌳</div>
            <p className="text-lg text-muted">
              {invite.inviter_name ? t("invitedBy", { name: invite.inviter_name }) : t("title")}
            </p>
            <h1 className="text-3xl font-bold leading-tight">{invite.family_name}</h1>
            <p className="text-muted">{t("members", { count: invite.member_count })}</p>
            {user ? (
              <JoinForm token={token} />
            ) : (
              <Link href={`/login?next=${encodeURIComponent(here)}`} className="btn-primary">
                {t("loginToJoin")}
              </Link>
            )}
          </div>
        )}
      </Page>
    </>
  );
}
