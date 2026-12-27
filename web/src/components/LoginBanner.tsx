"use client";

import { BRAND } from "@/lib/brand";
import { Logo } from "./Logo";

/**
 * Prominent banner shown at the top of the sign-in page so a cashier or
 * manager immediately knows which system they are signing into.
 */
export function LoginBanner({ subtitle }: { subtitle?: string }) {
  return (
    <header className="card space-y-2 p-6 mb-6">
      <div className="flex items-center gap-2">
        <Logo />
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Sign in to {BRAND}</h1>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
      </div>
      <hr className="border-t border-line" />
    </header>
  );
}
