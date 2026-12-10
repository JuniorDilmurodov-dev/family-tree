"use client";

import { signOut } from "@/app/actions";

/** Signing out also forgets the pages and photos saved on this phone for offline use. */
export function SignOutForm({ label }: { label: string }) {
  function forgetSaved() {
    if ("caches" in window) {
      caches.delete("ft-pages").catch(() => {});
      caches.delete("ft-photos").catch(() => {});
    }
  }
  return (
    <form action={signOut} onSubmit={forgetSaved} className="mt-auto pt-6 text-center">
      <button type="submit" className="min-h-11 px-4 text-sm font-medium text-muted underline hover:text-ink">
        {label}
      </button>
    </form>
  );
}
