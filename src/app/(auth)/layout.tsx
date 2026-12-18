import type { ReactNode } from "react";
import Image from "next/image";
import { BrandLink } from "@/components/layout/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface lg:flex-row">
      <aside className="relative hidden flex-1 flex-col justify-between overflow-hidden bg-[#0B1F3A] p-10 text-white lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full border-[48px] border-[#1D6FE9]/20"
        />
        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
            <Image
              src="/brand/logo-mark.svg"
              alt=""
              width={28}
              height={28}
              unoptimized
              priority
              className="shrink-0"
            />
          </span>
          <span className="text-lg font-bold tracking-tight">
            Tech<span className="text-[#5BA0FF]">Da</span>Adda
          </span>
        </div>
        <div className="relative max-w-md">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5BA0FF]">
            Team CRM
          </p>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Every lead, call and quote in one place.
          </h2>
          <p className="mt-3 text-base text-slate-300">
            A focused CRM for the TechDaAdda team to qualify local businesses, follow up on time and close website and
            app projects.
          </p>
        </div>
        <p className="relative text-xs text-slate-400">Internal use only · Access is logged</p>
      </aside>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="mb-8 lg:hidden">
          <BrandLink href="/login" />
        </div>
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
