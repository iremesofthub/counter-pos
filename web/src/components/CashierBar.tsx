"use client";

import { ChefHat, MonitorCheck, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConfig } from "@/lib/config";
import { has, type FeatureKey } from "@/lib/features";
import { canOpen } from "@/lib/roles";
import { useCurrent } from "./useMe";

const PAGES: { href: string; label: string; icon: typeof ChefHat; feature?: FeatureKey }[] = [
  { href: "/pos", label: "Till", icon: ShoppingCart },
  { href: "/kitchen", label: "Kitchen", icon: ChefHat, feature: "kitchen" },
  { href: "/reception", label: "Reception", icon: MonitorCheck, feature: "reception" },
];

/** The cashier's screens, one tap apart, pinned to the bottom. Nothing is drawn for other roles. */
export function CashierBar() {
  const pathname = usePathname();
  const config = useConfig();
  const me = useCurrent();
  if (me?.role !== "cashier") return null;
  const pages = PAGES.filter((p) => canOpen(me.role, p.href) && (!p.feature || (config !== undefined && has(config, p.feature))));
  if (pages.length < 2) return null;
  return (
    <nav aria-label="Cashier screens" data-cashier-bar className="sticky bottom-0 z-10 flex justify-center gap-2 border-t border-line bg-bg p-2">
      {pages.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}
          className={`btn min-h-14 max-w-56 flex-1 justify-center text-base ${pathname === href ? "btn-primary" : ""}`}>
          <Icon size={20} />{label}
        </Link>
      ))}
    </nav>
  );
}
