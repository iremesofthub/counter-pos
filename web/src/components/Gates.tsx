"use client";

import { usePathname } from "next/navigation";
import { AuthGate } from "./AuthGate";
import { ImpersonationBar } from "./ImpersonationBar";
import { PrintProvider } from "./Print";
import { ReportEmailPrompt } from "./ReportEmail";
import { RoleGate } from "./RoleGate";
import { Sync } from "./Sync";
import { ThemeSync } from "./ThemeSync";
import { UpdateWatch } from "./UpdateWatch";

/** Staff screens need a signed-in account. The customer menu has none, and no data of the till. */
export function Gates({ children }: { children: React.ReactNode }) {
  if (usePathname() === "/m") return children;
  return (
    <AuthGate>
      <ThemeSync />
      <PrintProvider>
        <RoleGate>{children}</RoleGate>
        <ReportEmailPrompt />
        <ImpersonationBar />
      </PrintProvider>
      <Sync />
      <UpdateWatch />
    </AuthGate>
  );
}
