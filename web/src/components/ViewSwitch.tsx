"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PLATFORM } from "@/lib/account";
import { isPlatformPath, useSuperadmin } from "@/lib/platform";
import { useAccount } from "./useMe";

/** The superadmin's one login has two sides: every business, and their own cafe. */
export function ViewSwitch() {
  const platform = isPlatformPath(usePathname());
  const superadmin = useSuperadmin();
  const noBusiness = useAccount()?.business === PLATFORM;
  if (!superadmin || noBusiness) return null;
  return (
    <nav aria-label="View" className="flex shrink-0 gap-0.5 rounded-lg bg-tint p-0.5 text-[13px] font-medium">
      {[{ href: "/superadmin", label: "Platform", on: platform }, { href: "/", label: "My cafe", on: !platform }].map(({ href, label, on }) => (
        <Link key={href} href={href} aria-current={on ? "true" : undefined}
          className={`whitespace-nowrap rounded-md px-3 py-1.5 ${on ? "bg-surface shadow-sm" : "text-muted"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
