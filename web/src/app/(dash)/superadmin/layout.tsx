"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSuperadmin } from "@/lib/platform";

/**
 * The Platform screens are for the superadmin, signed in as themself (not someone on a PIN).
 * This only decides what is shown; the server refuses everyone else whatever the screen does.
 */
export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  const superadmin = useSuperadmin();
  const router = useRouter();

  useEffect(() => {
    if (superadmin === false) router.replace("/");
  }, [superadmin, router]);

  if (superadmin) return children;
  if (superadmin === false) return null;
  return <p role="status" className="card p-6 text-center text-muted">Checking your access… This needs internet the first time.</p>;
}
