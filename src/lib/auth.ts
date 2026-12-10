import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  /** Name from Google (or another provider), to prefill the name step. */
  providerName: string | null;
};

/**
 * The signed-in user, or null. The login token's signature is checked on our
 * server with Supabase's public key (getClaims), so it can be trusted without
 * an extra trip to Supabase on every page.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", claims.sub)
    .maybeSingle();

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    displayName: profile?.display_name ?? null,
    providerName: providerName(claims.user_metadata),
  };
});

function providerName(meta: unknown): string | null {
  if (!meta || typeof meta !== "object") return null;
  const m = meta as Record<string, unknown>;
  const name = m.full_name ?? m.name;
  return typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : null;
}

/**
 * Use at the top of a page that needs a signed-in user with a name.
 * `here` is the page's own path, so the user comes back after logging in.
 */
export async function requireUser(here: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(here)}`);
  if (!user.displayName) redirect(`/welcome?next=${encodeURIComponent(here)}`);
  return user;
}

/** Only allow redirects to our own pages, never to another site. */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
