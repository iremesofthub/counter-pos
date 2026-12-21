"use client";

import { useSyncExternalStore } from "react";
import { NotificationBell } from "./NotificationBell";
import { ProfileMenu } from "./ProfileMenu";

function tick(notify: () => void) {
  const timer = setInterval(notify, 5_000);
  return () => clearInterval(timer);
}

/** The current minute in the browser; 0 while prerendering, where the time is not known. */
function useMinute() {
  return useSyncExternalStore(tick, () => Math.floor(Date.now() / 60_000) * 60_000, () => 0);
}

/** The right side of the top bar: notifications, date and the profile menu. Table calls belong to the waiter screen only. */
export function HeaderTools() {
  const now = useMinute();
  return (
    <div className="ml-auto flex items-center gap-3">
      <NotificationBell now={now} />
      {now > 0 && (
        <div className="border-l border-line pl-3 text-xs leading-tight text-muted max-lg:hidden">
          <div>{new Date(now).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</div>
          <div>{new Date(now).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</div>
        </div>
      )}
      <div className="border-l border-line pl-3">
        <ProfileMenu />
      </div>
    </div>
  );
}
