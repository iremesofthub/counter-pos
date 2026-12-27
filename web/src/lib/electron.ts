"use client";

import { useSyncExternalStore } from "react";

export type UpdateAvailableInfo = {
  version: string;
  releaseNotes?: string;
  releaseDate?: string | null;
};

export type UpdateDownloadedInfo = {
  version?: string;
};

export type UpdateCheck =
  | { status: "available"; version: string }
  | { status: "current" | "failed" | "dev" };

/** Sent by the header button so a closed prompt opens again. */
export const SHOW_UPDATE_EVENT = "counter:show-update";

/** Bridge exposed by electron/preload.cjs. Undefined in the browser/PWA builds. */
export type ElectronAPI = {
  getAppVersion: () => Promise<string>;
  onUpdateAvailable: (callback: (info: UpdateAvailableInfo) => void) => () => void;
  onDownloadProgress: (callback: (percent: number) => void) => () => void;
  onUpdateDownloaded: (callback: (info: UpdateDownloadedInfo) => void) => () => void;
  onUpdateError: (callback: (message: string) => void) => () => void;
  /** Optional: an app installed before the button has a preload without these two. */
  checkForUpdate?: () => Promise<UpdateCheck>;
  pendingUpdate?: () => Promise<string | null>;
  /** Opens Google sign-in in the computer's browser. False where it has to stay in the window. */
  openSignIn?: (url: string) => Promise<boolean>;
  startUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
  minimizeWindow: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  onMaximizedChange: (callback: (maximized: boolean) => void) => () => void;
  setWindowBackground: (color: string) => Promise<void>;
};

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

// What the download is doing, for the header to show once the prompt is closed.
let updateStatus = "";
const statusListeners = new Set<() => void>();

export function setUpdateStatus(text: string) {
  updateStatus = text;
  statusListeners.forEach((l) => l());
}

export function useUpdateStatus(): string {
  return useSyncExternalStore(
    (l) => { statusListeners.add(l); return () => statusListeners.delete(l); },
    () => updateStatus,
    () => "",
  );
}

// The bridge never changes during a page's lifetime, so there is nothing to subscribe to.
const subscribe = () => () => {};

/** True only inside the Electron cashier shell; false on the web and during SSR. */
export function useIsElectron(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => typeof window !== "undefined" && Boolean(window.electronAPI),
    () => false,
  );
}
