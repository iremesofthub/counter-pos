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

/** Bridge exposed by electron/preload.cjs. Undefined in the browser/PWA builds. */
export type ElectronAPI = {
  getAppVersion: () => Promise<string>;
  onUpdateAvailable: (callback: (info: UpdateAvailableInfo) => void) => () => void;
  onDownloadProgress: (callback: (percent: number) => void) => () => void;
  onUpdateDownloaded: (callback: (info: UpdateDownloadedInfo) => void) => () => void;
  onUpdateError: (callback: (message: string) => void) => () => void;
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
