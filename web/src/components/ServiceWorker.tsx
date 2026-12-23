"use client";

import { useEffect } from "react";

/** Keeps the app loading without internet. Production only, so development is never stale. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js");
    navigator.serviceWorker.ready.then((reg) => {
      // Files fetched before the worker took control are not cached yet, so hand them over.
      const assets = performance.getEntriesByType("resource").map((e) => e.name);
      reg.active?.postMessage({ cache: ["/", "/pos", "/stock", "/stock/suppliers", "/stock/purchase-orders", "/stock/receiving", "/stock/reports", "/kitchen", "/reception", "/settings", "/settings/features", "/settings/staff", "/account", "/account/edit", "/superadmin", "/menu", "/reports", "/waiter", "/settings/tables", "/settings/printer", "/settings/email", ...assets] });
    });
  }, []);
  return null;
}
