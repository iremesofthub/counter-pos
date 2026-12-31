"use client";

import { useEffect } from "react";

/** Keeps the app loading without internet. Production only, so development is never stale. */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      // A production build run earlier on this address leaves its worker behind, and it would serve old code.
      navigator.serviceWorker.getRegistrations().then(async (found) => {
        if (found.length === 0) return;
        await Promise.all(found.map((r) => r.unregister()));
        await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
        location.reload();
      });
      return;
    }
    navigator.serviceWorker.register("/sw.js");
    navigator.serviceWorker.ready.then((reg) => {
      // Files fetched before the worker took control are not cached yet, so hand them over.
      const assets = performance.getEntriesByType("resource").map((e) => e.name);
      reg.active?.postMessage({ cache: ["/", "/pos", "/new-product", "/close", "/stock", "/stock/reports", "/kitchen", "/reception", "/pickup", "/settings", "/settings/features", "/settings/staff", "/account", "/account/edit", "/account/preferences", "/superadmin", "/superadmin/businesses", "/superadmin/business", "/superadmin/plans", "/superadmin/logs", "/menu", "/reports", "/waiter", "/settings/tables", "/settings/printer", "/settings/email", "/settings/devices", "/logo.png", "/preloader.mp4", ...assets] });
    });
  }, []);
  return null;
}
