"use client";

import { Check, Download, RefreshCw, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useIsElectron } from "@/lib/electron";

type Stage = "hidden" | "available" | "downloading" | "ready";

type UpdateState = {
  stage: Stage;
  version: string;
  notes: string;
  progress: number;
  error: string;
  installing: boolean;
};

const INITIAL: UpdateState = { stage: "hidden", version: "", notes: "", progress: 0, error: "", installing: false };

const clampPercent = (value: number) =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0;

/** Release notes arrive as plain text, HTML or an array joined by the main process. */
function cleanReleaseNotes(notes?: string): string {
  if (!notes) return "";
  return notes
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 900);
}

const PRIMARY_BUTTON =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 px-4 text-[13px] font-semibold text-zinc-950 shadow-[0_12px_32px_-12px_rgba(249,115,22,0.8),inset_0_1px_0_rgba(255,255,255,0.35)] transition-[filter,transform,opacity] duration-150 hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900 disabled:active:scale-100";

const SECONDARY_BUTTON =
  "inline-flex h-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[13px] font-medium text-zinc-300 transition-colors duration-150 hover:bg-white/[0.09] hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900";

/**
 * Update prompt rendered at the root layout. Electron's main process pushes update events
 * through window.electronAPI; in the browser this component renders nothing.
 */
export function UpdateModal() {
  const isElectron = useIsElectron();
  const [state, setState] = useState<UpdateState>(INITIAL);
  const primaryRef = useRef<HTMLButtonElement>(null);
  // "Remind Me Later" hides the prompt for this version until the app restarts.
  const dismissed = useRef<string | null>(null);

  useEffect(() => {
    const api = isElectron ? window.electronAPI : undefined;
    if (!api) return;

    const offAvailable = api.onUpdateAvailable((info) => {
      if (!info?.version) return;
      const version = info.version;
      setState((current) => {
        if (dismissed.current === version) return current;
        return {
          ...current,
          stage: "available",
          version,
          notes: cleanReleaseNotes(info.releaseNotes),
          progress: 0,
          error: "",
          installing: false,
        };
      });
    });

    const offProgress = api.onDownloadProgress((percent) => {
      const next = clampPercent(percent);
      setState((current) => {
        if (current.stage === "ready" || current.stage === "hidden") return current;
        return { ...current, stage: "downloading", progress: next, error: "" };
      });
    });

    const offDownloaded = api.onUpdateDownloaded((info) => {
      setState((current) => ({
        ...current,
        stage: "ready",
        version: info?.version || current.version,
        progress: 100,
        error: "",
        installing: false,
      }));
    });

    const offError = api.onUpdateError(() => {
      setState((current) => {
        // Background check failures (offline, placeholder feed) stay silent.
        if (current.stage !== "downloading") return current;
        return {
          ...current,
          stage: "available",
          progress: 0,
          installing: false,
          error: "The update could not be downloaded. Check your connection and try again.",
        };
      });
    });

    return () => {
      offAvailable();
      offProgress();
      offDownloaded();
      offError();
    };
  }, [isElectron]);

  const visible = isElectron && state.stage !== "hidden";

  useEffect(() => {
    if (!visible) return;
    primaryRef.current?.focus();
  }, [visible, state.stage]);

  useEffect(() => {
    if (state.stage !== "available") return;
    const version = state.version;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      dismissed.current = version;
      setState((current) => (current.stage === "available" ? { ...current, stage: "hidden" } : current));
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state.stage, state.version]);

  if (!visible) return null;

  function remindLater() {
    dismissed.current = state.version;
    setState((current) => ({ ...current, stage: "hidden" }));
  }

  async function downloadUpdate() {
    const api = window.electronAPI;
    if (!api) return;
    setState((current) => ({ ...current, stage: "downloading", progress: 0, error: "" }));
    try {
      await api.startUpdate();
    } catch {
      setState((current) => ({
        ...current,
        stage: "available",
        progress: 0,
        error: "The update could not be started. Please try again.",
      }));
    }
  }

  async function installUpdate() {
    const api = window.electronAPI;
    if (!api || state.installing) return;
    setState((current) => ({ ...current, installing: true }));
    try {
      await api.installUpdate();
    } catch {
      setState((current) => ({ ...current, installing: false }));
    }
  }

  const { stage, version, notes, error, installing } = state;
  const percent = clampPercent(state.progress);
  const title = stage === "available" ? "Update available" : stage === "downloading" ? "Downloading update" : "Update ready to install";

  return (
    <div className="update-overlay fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        aria-describedby="update-modal-description"
        className="update-dialog relative w-full max-w-[440px] overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/95 text-zinc-100 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.04)] backdrop-blur-xl"
      >
        {/* Ambient accent glow + top highlight */}
        <div aria-hidden className="pointer-events-none absolute -top-28 left-1/2 h-56 w-[360px] -translate-x-1/2 rounded-full bg-orange-500/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

        <div className="relative p-6">
          <div className="flex items-start justify-between gap-3">
            {stage === "ready" ? (
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-300 to-emerald-500 text-emerald-950 shadow-[0_10px_30px_-8px_rgba(52,211,153,0.6),inset_0_1px_0_rgba(255,255,255,0.45)]">
                <Check size={22} strokeWidth={3} />
              </span>
            ) : (
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-zinc-950 shadow-[0_10px_30px_-8px_rgba(249,115,22,0.7),inset_0_1px_0_rgba(255,255,255,0.35)]">
                {stage === "available" ? <Sparkles size={21} strokeWidth={2.25} /> : <Download size={21} strokeWidth={2.25} />}
              </span>
            )}

            {stage === "available" && (
              <button
                type="button"
                onClick={remindLater}
                aria-label="Remind me later"
                className="-mr-1.5 -mt-1.5 grid size-8 place-items-center rounded-lg text-zinc-500 transition-colors duration-150 hover:bg-white/[0.06] hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <h2 id="update-modal-title" className="text-[19px] font-semibold tracking-[-0.015em] text-zinc-50">
              {title}
            </h2>
            {version && (
              <span className="rounded-full border border-orange-400/25 bg-orange-400/10 px-2 py-0.5 text-[11px] font-semibold text-orange-300 tabular-nums">
                v{version}
              </span>
            )}
          </div>

          {stage === "available" && (
            <>
              <p id="update-modal-description" className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">
                A new version of Counter is ready to install. Download it now and choose when to restart.
              </p>

              {notes ? (
                <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.035] p-3">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">What&apos;s new</div>
                  <p className="max-h-28 overflow-y-auto whitespace-pre-line pr-1 text-[13px] leading-relaxed text-zinc-300">{notes}</p>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.035] px-3 py-2.5 text-[13px] leading-relaxed text-zinc-400">
                  Includes the latest improvements, performance fixes and reliability updates.
                </div>
              )}

              {error && (
                <p role="alert" className="mt-3 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-[12px] leading-relaxed text-red-300">
                  {error}
                </p>
              )}

              <div className="mt-6 flex items-center gap-2.5">
                <button type="button" onClick={remindLater} className={`${SECONDARY_BUTTON} flex-1`}>
                  Remind Me Later
                </button>
                <button ref={primaryRef} type="button" onClick={downloadUpdate} className={`${PRIMARY_BUTTON} flex-1`}>
                  <Download size={15} strokeWidth={2.5} />
                  Download Update
                </button>
              </div>
            </>
          )}

          {stage === "downloading" && (
            <>
              <p id="update-modal-description" className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">
                Fetching Counter {version ? `v${version}` : "update"} in the background. You can keep selling while it downloads.
              </p>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <span className="text-zinc-400">Downloading…</span>
                  <span className="font-semibold tabular-nums text-zinc-50">{percent}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Update download progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08] ring-1 ring-inset ring-white/[0.06]"
                >
                  <div
                    className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-orange-500 via-orange-400 to-amber-300 shadow-[0_0_12px_rgba(251,146,60,0.6)] transition-[width] duration-300 ease-out"
                    style={{ width: `${percent}%` }}
                  >
                    <span aria-hidden className="update-progress-shine" />
                  </div>
                </div>
                <p className="mt-3 text-[12px] leading-relaxed text-zinc-500">
                  Keep the app open — you&apos;ll be asked to restart once the download finishes.
                </p>
              </div>
            </>
          )}

          {stage === "ready" && (
            <>
              <p id="update-modal-description" className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">
                Counter {version ? `v${version}` : "update"} has been downloaded. Restart the app to finish installing the update.
              </p>

              <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-2.5">
                <Check size={15} strokeWidth={3} className="shrink-0 text-emerald-300" />
                <span className="text-[12px] leading-relaxed text-emerald-100/80">
                  Download complete and verified. Your data and drafts stay exactly as they are.
                </span>
              </div>

              <div className="mt-6">
                <button
                  ref={primaryRef}
                  type="button"
                  onClick={installUpdate}
                  disabled={installing}
                  className={`${PRIMARY_BUTTON} w-full`}
                >
                  <RefreshCw size={15} strokeWidth={2.5} className={installing ? "animate-spin" : ""} />
                  {installing ? "Restarting…" : "Restart & Install"}
                </button>
                <p className="mt-2.5 text-center text-[11px] text-zinc-500">
                  Counter will close and reopen with the latest version.
                </p>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
