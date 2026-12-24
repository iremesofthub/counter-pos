"use client";

import { ChefHat } from "lucide-react";
import { type FocusEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { useIsElectron } from "@/lib/electron";

const CONTROL_BUTTON =
  "grid h-full w-[38px] place-items-center text-zinc-600 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-black/25 dark:text-[#bcbcbc] dark:focus-visible:ring-white/30";
const CONTROL_HOVER =
  "hover:bg-black/[0.06] hover:text-zinc-950 active:bg-black/[0.1] dark:hover:bg-white/[0.06] dark:hover:text-white dark:active:bg-white/[0.1]";
const CLOSE_HOVER = "hover:bg-red-500 hover:text-white active:bg-red-600";

const DARK_BACKGROUND = "#0f0f0f";
const LIGHT_BACKGROUND = "#fbfbfb";

function MinimizeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M1.9 6h8.2" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
    </svg>
  );
}

function MaximizeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <rect x="1.6" y="1.6" width="8.8" height="8.8" rx="1" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

function RestoreIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <rect x="1.5" y="3.3" width="7.2" height="7.2" rx="1" stroke="currentColor" strokeWidth="1.1" />
      <path
        d="M3.7 3.2V2.5c0-.6.4-1 1-1h4.8c.6 0 1 .4 1 1v4.8c0 .6-.4 1-1 1h-.7"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.1 2.1l7.8 7.8M9.9 2.1l-7.8 7.8" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Frameless desktop title bar shown only inside the Electron shell: the chef-hat
 * badge on the left and the window controls on the right. While the window is
 * maximized it auto-hides and slides back in when the top edge is hovered or tapped.
 */
export function CustomTitleBar() {
  const isElectron = useIsElectron();
  if (!isElectron) return null;
  return <TitleBar />;
}

const HIDE_DELAY_MS = 250;

function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const [revealed, setRevealed] = useState(true);
  const hideTimer = useRef<number | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  const cancelHide = useCallback(() => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const scheduleHide = useCallback(
    (delay = HIDE_DELAY_MS) => {
      cancelHide();
      hideTimer.current = window.setTimeout(() => {
        hideTimer.current = null;
        setRevealed(false);
      }, delay);
    },
    [cancelHide],
  );

  const reveal = useCallback(() => {
    cancelHide();
    setRevealed(true);
  }, [cancelHide]);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    let cancelled = false;

    api
      .isWindowMaximized()
      .then((value) => {
        if (!cancelled) {
          setMaximized(value);
          setRevealed(!value);
        }
      })
      .catch(() => {});

    // Maximized starts hidden until the top edge is hovered/tapped; restored always shows.
    const offMaximized = api.onMaximizedChange((value) => {
      setMaximized(value);
      setRevealed(!value);
    });
    return () => {
      cancelled = true;
      offMaximized();
    };
  }, []);

  // Keep the native window surface in step with the page theme so the frameless
  // window never flashes the wrong colour while loading, resizing or maximized.
  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    const syncWindowBackground = () => {
      const color = document.documentElement.classList.contains("dark") ? DARK_BACKGROUND : LIGHT_BACKGROUND;
      const pending = api.setWindowBackground?.(color);
      pending?.catch(() => {});
    };
    syncWindowBackground();
    const observer = new MutationObserver(syncWindowBackground);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  // Maximized content reclaims the title bar height while the bar is hidden.
  useEffect(() => {
    const root = document.documentElement;
    if (maximized) root.dataset.titlebarCollapsed = "true";
    else delete root.dataset.titlebarCollapsed;
    return () => {
      delete root.dataset.titlebarCollapsed;
    };
  }, [maximized]);

  useEffect(() => () => cancelHide(), [cancelHide]);

  // Tapping or clicking outside a revealed bar hides it again (mostly for touch).
  useEffect(() => {
    if (!maximized || !revealed) return;
    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && headerRef.current?.contains(target)) {
        cancelHide();
        return;
      }
      setRevealed(false);
    }
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
  }, [maximized, revealed, cancelHide]);

  const visible = !maximized || revealed;

  function handlePointerEnter(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "touch") return;
    if (maximized) reveal();
  }

  function handlePointerLeave(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "touch") return;
    if (maximized) scheduleHide();
  }

  function handlePointerDown() {
    if (maximized) cancelHide();
  }

  function handleFocus() {
    if (maximized) reveal();
  }

  function handleBlur(event: FocusEvent<HTMLElement>) {
    if (maximized && !event.currentTarget.contains(event.relatedTarget as Node | null)) scheduleHide();
  }

  function minimize() {
    window.electronAPI?.minimizeWindow().catch(() => {});
  }

  function toggleMaximize() {
    window.electronAPI
      ?.toggleMaximize()
      .then((value) => {
        setMaximized(value);
        setRevealed(!value);
      })
      .catch(() => {});
  }

  function close() {
    window.electronAPI?.closeWindow().catch(() => {});
  }

  return (
    <>
      {/* Hover / tap strip at the top edge that reveals the bar when maximized. */}
      {maximized && (
        <div
          aria-hidden
          className="titlebar-no-drag titlebar-reveal-zone fixed inset-x-0 top-0 z-[55] touch-manipulation"
          onPointerEnter={reveal}
          onPointerMove={reveal}
          onPointerDown={reveal}
        />
      )}

      <header
        ref={headerRef}
        aria-label="Application title bar"
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onFocusCapture={handleFocus}
        onBlur={handleBlur}
        className={`titlebar-drag fixed inset-x-0 top-0 z-[60] flex h-[54px] items-center border-y border-line bg-bg pl-4 transition-transform duration-200 ease-out will-change-transform select-none dark:border-white/[0.08] dark:bg-[#0f0f0f] ${
          visible ? "translate-y-0" : "pointer-events-none -translate-y-full"
        } ${
          maximized && visible
            ? "shadow-[0_10px_30px_-8px_rgba(0,0,0,0.22)] dark:shadow-[0_10px_30px_-8px_rgba(0,0,0,0.65)]"
            : ""
        }`}
        >
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-gradient-to-br from-[#fd8508] to-[#fc5100] text-zinc-950 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18),inset_0_1px_0_rgba(255,255,255,0.22)]"
          >
            <ChefHat size={16} strokeWidth={2.5} />
          </span>

          <div className="titlebar-no-drag ml-auto flex h-full shrink-0 items-center pr-[13px]">
            <button
              type="button"
              onClick={minimize}
              aria-label="Minimize window"
              title="Minimize"
              className={`${CONTROL_BUTTON} ${CONTROL_HOVER}`}
            >
              <MinimizeIcon />
            </button>
            <button
              type="button"
              onClick={toggleMaximize}
              aria-label={maximized ? "Restore window" : "Maximize window"}
              title={maximized ? "Restore" : "Maximize"}
              className={`${CONTROL_BUTTON} ${CONTROL_HOVER}`}
            >
              {maximized ? <RestoreIcon /> : <MaximizeIcon />}
            </button>
            <button
              type="button"
              onClick={close}
              aria-label="Close window"
              title="Close"
              className={`${CONTROL_BUTTON} ${CLOSE_HOVER}`}
            >
              <CloseIcon />
            </button>
          </div>
      </header>
    </>
  );
}
