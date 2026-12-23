"use client";

import { useSyncExternalStore } from "react";
import { ACCOUNT_KEY, readAccount, type Account } from "@/lib/account";
import { useMe } from "@/lib/staff";

const none = () => () => {};

export function useAccount(): Account | null {
  return readAccount(useSyncExternalStore(none, () => localStorage.getItem(ACCOUNT_KEY), () => null));
}

/** Who is using this screen, and their role. */
export function useCurrent() {
  const account = useAccount();
  return useMe(account?.userId ?? "", account?.role, account?.email);
}
