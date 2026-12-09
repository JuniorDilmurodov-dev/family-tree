"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { isSupabaseConfigured } from "@/lib/env";

export async function setLocale(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  // Remember it on the profile too, so notifications come in the right language.
  // A failure here must not break switching the language on screen.
  if (!isSupabaseConfigured) return;
  try {
    const user = await getCurrentUser();
    if (user) {
      const supabase = await createClient();
      await supabase.from("profiles").update({ locale }).eq("id", user.id);
    }
  } catch (error) {
    console.error("setLocale: could not save locale on profile", error);
  }
  // The switcher refreshes the page itself (router.refresh), so no revalidatePath here.
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export type FormState = { error?: string } | undefined;

export async function saveName(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const next = safeNext(formData.get("next"));
  if (!name) return { error: "empty" };

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ display_name: name }).eq("id", user.id);
  if (error) return { error: error.message };
  redirect(next);
}

export async function createFamily(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (!name) return { error: "empty" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_family", { family_name: name });
  if (error || !data) return { error: error?.message ?? "failed" };
  redirect(`/f/${data}`);
}

export async function joinFamily(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invite", { invite_token: token });
  if (error || !data) return { error: error?.message ?? "failed" };
  // New relatives first say which person in the tree they are.
  redirect(`/f/${data}/me`);
}

export async function resetInvite(familyId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reset_invite", { fid: familyId });
  if (error) return null;
  return data as string;
}
