"use client";

import { Armchair, ArrowLeft, ArrowRight, BarChart3, BellRing, BookOpen, ClipboardCheck, Building2, CreditCard, ChefHat, MonitorCheck, LayoutDashboard, Package, PackageCheck, PackagePlus, PanelLeft, ShoppingCart, Settings as SettingsIcon, TrendingUp, ScrollText } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PLATFORM } from "@/lib/account";
import { BRAND } from "@/lib/brand";
import { useConfig } from "@/lib/config";
import { has, type FeatureKey } from "@/lib/features";
import { isPlatformPath, useSuperadmin } from "@/lib/platform";
import { canOpen } from "@/lib/roles";
import { loadSettings, missingSetup, useSettings } from "@/lib/settings";
import { HeaderTools } from "./HeaderTools";
import { useIsElectron } from "@/lib/electron";
import { useAccount, useCurrent } from "./useMe";

type Item = { href: string; label: string; icon: typeof Package; feature?: FeatureKey };

// Shared screens have no feature, so they show once whatever the business types are.
const NAV: { group: string; items: Item[] }[] = [
  { group: "Sales", items: [{ href: "/", label: "Overview", icon: LayoutDashboard }, { href: "/pos", label: "Point of sale", icon: ShoppingCart }, { href: "/new-product", label: "Add product", icon: PackagePlus }, { href: "/pickup", label: "Reception", icon: PackageCheck, feature: "reception" }, { href: "/kitchen", label: "Kitchen display", icon: ChefHat, feature: "kitchen" }, { href: "/reception", label: "Reception display", icon: MonitorCheck, feature: "reception" }, { href: "/waiter", label: "Waiter", icon: BellRing, feature: "digital_menu" }] },
  { group: "Stock", items: [{ href: "/stock", label: "Stock", icon: Package }, { href: "/stock/reports", label: "Stock reports", icon: TrendingUp }] },
  { group: "Menu", items: [{ href: "/menu", label: "Menu", icon: BookOpen }, { href: "/settings/tables", label: "Tables", icon: Armchair, feature: "digital_menu" }] },
  { group: "Reports", items: [{ href: "/close", label: "Close day", icon: ClipboardCheck }, { href: "/reports", label: "Reports", icon: BarChart3 }] },
  { group: "Settings", items: [{ href: "/settings", label: "Settings", icon: SettingsIcon }] },
];

/** What the sidebar lists in the superadmin's Platform view. */
const PLATFORM_NAV: typeof NAV = [
  { group: "Platform", items: [{ href: "/superadmin", label: "Overview", icon: LayoutDashboard }, { href: "/superadmin/businesses", label: "Businesses", icon: Building2 }, { href: "/superadmin/plans", label: "Plans", icon: CreditCard }, { href: "/superadmin/logs", label: "Logs", icon: ScrollText }] },
];

/** The cashier already shown their first screen since the app was loaded. */
let landed = "";

/** `header` replaces the top bar's contents and `full` lets the page use the whole width; the sidebar is the same everywhere. */
export function Shell({ children, header, full }: { children: React.ReactNode; header?: React.ReactNode; full?: boolean }) {
  const pathname = usePathname();
  const settings = useSettings();
  const config = useConfig();
  const me = useCurrent();
  const desktop = useIsElectron();
  const superadmin = useSuperadmin();
  const platform = isPlatformPath(pathname) && superadmin === true;
  // One business is opened from the list, so the list stays highlighted.
  const current = pathname === "/superadmin/business" ? "/superadmin/businesses" : pathname;
  const shown = (item: Item) =>
    (!item.feature || (config !== undefined && has(config, item.feature))) && (!me || canOpen(me.role, item.href, me.hidden));
  const [collapsed, setCollapsed] = useState(true);
  // Desktop app: a collapsed sidebar opens over the page while the pointer is on it, or after a touch.
  const [peek, setPeek] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  const touched = useRef(false);
  const open = !collapsed || (desktop && peek);
  const overlaid = collapsed && open;
  useEffect(() => {
    if (!peek) return;
    const outside = (e: PointerEvent) => { if (!sidebar.current?.contains(e.target as Node)) setPeek(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [peek]);
  // Phones: the sidebar is hidden and slides over the page from the menu button. It belongs to the page it was opened on, so moving away closes it.
  const [drawerOn, setDrawerOn] = useState<string>();
  const drawer = drawerOn === pathname;
  useEffect(() => {
    if (!drawer) return;
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOn(undefined); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [drawer]);
  const router = useRouter();
  const noBusiness = useAccount()?.business === PLATFORM;
  const canSetUp = me?.role === "owner" && !noBusiness;
  const missing = missingSetup(settings);
  // The till opens straight on the point of sale; after that a cashier may open Overview.
  useEffect(() => {
    if (!me?.userId || me.role !== "cashier" || landed === me.userId) return;
    landed = me.userId;
    if (pathname === "/") router.replace("/pos");
  }, [pathname, me, router]);
  // Once per visit, someone who can fix a missing name or logo is taken to Settings from the Overview.
  useEffect(() => {
    if (pathname !== "/" || !canSetUp || sessionStorage.getItem("counter.setup")) return;
    loadSettings().then((saved) => {
      if (missingSetup(saved).length === 0) return;
      sessionStorage.setItem("counter.setup", "shown");
      router.replace("/settings");
    });
  }, [pathname, canSetUp, router]);
  // The Platform belongs to the app, not to a cafe, so it carries the app's own name and logo.
  const business = platform || missing.includes("name") ? BRAND : settings.name;
  const logo = platform ? "/logo.png" : settings.logo;
  const corner = (
    <>
      {logo
        // eslint-disable-next-line @next/next/no-img-element -- a data URL from this device, or the app's own file
        ? <img src={logo} alt="" className="size-8 shrink-0 rounded-md bg-white object-contain" />
        : <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent font-bold text-accent-contrast">{business[0]}</span>}
      <span className={`truncate font-semibold ${open ? "" : "md:hidden"}`}>{business}</span>
    </>
  );
  return (
    <div className="group/shell flex min-h-[calc(100vh-var(--titlebar-height))]" data-sidebar={collapsed ? "collapsed" : "open"}>
      <aside
        ref={sidebar}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setPeek(true); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setPeek(false); }}
        onPointerDown={(e) => { touched.current = e.pointerType !== "mouse"; }}
        onClick={(e) => { if ((e.target as Element).closest("a")) setDrawerOn(undefined); }}
        onClickCapture={(e) => {
          if (!desktop || drawer || !touched.current) return;
          // The first touch only opens it; a touch on a link in the open sidebar follows it and closes.
          if (!open) {
            e.preventDefault();
            e.stopPropagation();
            setPeek(true);
          } else if ((e.target as Element).closest("a")) setPeek(false);
        }}
        className={`sticky top-[var(--titlebar-height)] flex h-[calc(100vh-var(--titlebar-height))] shrink-0 flex-col border-r border-line bg-bg ${open ? "w-[260px]" : "w-14"} ${overlaid ? "z-20 -mr-[204px]" : ""} max-md:fixed max-md:left-0 max-md:z-40 max-md:mr-0 max-md:h-[calc(100dvh-var(--titlebar-height))] max-md:w-[260px] max-md:transition-[translate,visibility] motion-reduce:transition-none ${drawer ? "" : "max-md:invisible max-md:-translate-x-full"}`}
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
          {canSetUp
            ? <Link href="/settings" className="flex min-w-0 items-center gap-2" title={missing.length ? `Add your business ${missing.join(" and ")}` : business}>{corner}</Link>
            : corner}
        </div>
        <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-2">
          {(platform ? PLATFORM_NAV : NAV).filter(({ items }) => items.some(shown)).map(({ group, items }) => (
            <div key={group}>
              <div className={`px-2 pb-1 text-xs font-medium text-muted ${open ? "" : "md:hidden"}`}>{group}</div>
              {items.filter(shown).map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} title={label}
                  className={`flex items-center gap-2 rounded-lg px-3 h-[34px] text-[13px] font-medium ${current === href ? "bg-tint" : "hover:bg-tint"}`}>
                  <Icon size={16} className="shrink-0" />
                  <span className={open ? "" : "md:hidden"}>{label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      {drawer && <div className="fixed inset-x-0 bottom-0 top-[var(--titlebar-height)] z-30 bg-black/40 md:hidden" onClick={() => setDrawerOn(undefined)} aria-hidden />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header data-app-bar className="sticky top-[var(--titlebar-height)] z-10 flex h-14 items-center gap-3 border-b border-line bg-bg px-4">
          <button className="btn max-md:hidden" onClick={() => setCollapsed(!collapsed)} aria-label="Collapse sidebar"><PanelLeft size={16} /></button>
          <button type="button" className="btn shrink-0 md:hidden" onClick={() => setDrawerOn(drawer ? undefined : pathname)} aria-label="Open menu" aria-expanded={drawer}><PanelLeft size={16} /></button>
          {/* The desktop window has no browser buttons. */}
          {desktop && (
            <div className="flex gap-1">
              <button type="button" className="rounded-lg p-2 text-muted hover:bg-tint" onClick={() => router.back()} aria-label="Back" title="Back"><ArrowLeft size={16} /></button>
              <button type="button" className="rounded-lg p-2 text-muted hover:bg-tint" onClick={() => router.forward()} aria-label="Forward" title="Forward"><ArrowRight size={16} /></button>
            </div>
          )}
          {header ?? (
            <>
              {!platform && <span className="truncate font-medium">{settings.name} · {settings.branch}</span>}
              <HeaderTools />
            </>
          )}
        </header>
        <main className={full ? "flex-1 p-4" : "mx-auto w-full max-w-[1400px] flex-1 p-4"}>{children}</main>
      </div>
    </div>
  );
}
