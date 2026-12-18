import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils/cn";

/** Official TechDaAdda mark from techdaadda.netlify.app */
export function BrandMark({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <Image
      src="/brand/logo-mark.svg"
      alt=""
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      priority
      unoptimized
    />
  );
}

export function BrandLink({
  className,
  href = "/overview",
  showCrm = true,
}: {
  className?: string;
  href?: string;
  showCrm?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn("group flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md", className)}
      aria-label="TechDaAdda CRM home"
    >
      <BrandMark
        size={40}
        className="transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="text-[15px] font-bold tracking-tight text-[#0B1F3A]">
          Tech<span className="text-[#1D6FE9]">Da</span>Adda
        </span>
        <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          {showCrm ? "CRM" : "Digital Solutions"}
        </span>
      </span>
    </Link>
  );
}
