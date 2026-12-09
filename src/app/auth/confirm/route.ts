import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";

// Where the link in the login email lands. Handles both Supabase link styles:
// ?token_hash=...&type=email (custom template) and ?code=... (default template).
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNext(
    url.searchParams.get("next") ?? decodeURIComponent(request.cookies.get("ft_next")?.value ?? ""),
  );
  const supabase = await createClient();

  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const code = url.searchParams.get("code");

  let ok = false;
  if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  } else if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  }

  const target = ok ? next : `/login?next=${encodeURIComponent(next)}&error=link`;
  const response = NextResponse.redirect(new URL(target, url.origin));
  response.cookies.delete("ft_next");
  return response;
}
