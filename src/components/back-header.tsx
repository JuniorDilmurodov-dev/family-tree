import Link from "next/link";

/** The sticky "← Back" bar at the top of inner pages. */
export function BackHeader({ href, label }: { href: string; label: string }) {
  return (
    <header className="sticky top-0 z-10 mx-auto flex w-full max-w-xl items-center gap-2 bg-cream/95 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
      <Link href={href} className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-leaf hover:bg-leaf-soft">
        <span aria-hidden className="text-2xl">←</span> {label}
      </Link>
    </header>
  );
}

export function InnerPage({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pt-1 pb-[max(2rem,env(safe-area-inset-bottom))]">
      {children}
    </main>
  );
}
