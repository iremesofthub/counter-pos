"use client";

import { BRAND } from "@/lib/brand";
import { Check, Download, RefreshCw, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SHOW_UPDATE_EVENT, setUpdateStatus, useIsElectron } from "@/lib/electron";

type Stage = "none" | "available" | "downloading" | "ready";

type UpdateState = {
  stage: Stage;
  /** The prompt can be closed while a download carries on behind it. */
  open: boolean;
  version: string;
  notes: string;
  progress: number;
  error: string;
};

const INITIAL: UpdateState = { stage: "none", open: false, version: "", notes: "", progress: 0, error: "" };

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

const CARD_SHELL =
  "update-dialog relative my-auto w-full max-w-[522px] rounded-[20px] bg-white shadow-[0_24px_70px_rgba(0,0,0,0.16),0_8px_24px_rgba(0,0,0,0.06)]";

const CLOSE_BUTTON =
  "-mr-1.5 -mt-1.5 grid size-8 cursor-pointer place-items-center rounded-lg text-[#9CA3AF] transition-colors duration-150 hover:bg-[#F3F4F6] hover:text-[#4B5563] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4775FF]";

const PRIMARY_BUTTON =
  "btn btn-primary min-h-[46px] flex-1 rounded-[12px] px-4 text-[13px] font-semibold";

const SECONDARY_BUTTON =
  "btn min-h-[46px] flex-1 rounded-[12px] border-[#E5E7EB] bg-white px-4 text-[13px] font-medium text-[#4B5563] hover:bg-[#F8FAFC]";

/**
 * Update prompt rendered at the root layout. Electron's main process pushes update events
 * through window.electronAPI; in the browser this component renders nothing.
 */
export function UpdateModal() {
  const isElectron = useIsElectron();
  const [state, setState] = useState<UpdateState>(INITIAL);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  // "Remind Me Later" keeps the prompt for this version closed until the app restarts.
  const dismissed = useRef<string | null>(null);

  useEffect(() => {
    const api = isElectron ? window.electronAPI : undefined;
    if (!api) return;

    const offAvailable = api.onUpdateAvailable((info) => {
      if (!info?.version) return;
      const version = info.version;
      setState((current) => {
        // A repeat check must not throw away a download, finished or not.
        if (current.stage === "downloading" || current.stage === "ready") return current;
        return {
          ...current,
          stage: "available",
          open: dismissed.current !== version,
          version,
          notes: cleanReleaseNotes(info.releaseNotes),
          progress: 0,
          error: "",
        };
      });
    });

    const offProgress = api.onDownloadProgress((percent) => {
      const next = clampPercent(percent);
      setState((current) => {
        if (current.stage === "ready" || current.stage === "none") return current;
        return { ...current, stage: "downloading", progress: next, error: "" };
      });
    });

    const offDownloaded = api.onUpdateDownloaded((info) => {
      setState((current) => ({
        ...current,
        stage: "ready",
        open: true,
        version: info?.version || current.version,
        progress: 100,
        error: "",
      }));
    });

    const offError = api.onUpdateError(() => {
      setState((current) => {
        // Background check failures (offline, placeholder feed) stay silent.
        if (current.stage !== "downloading") return current;
        return {
          ...current,
          stage: "available",
          open: true,
          progress: 0,
          error: "The update could not be downloaded. Check your connection and try again.",
        };
      });
    });

    const reopen = () => {
      dismissed.current = null;
      setState((current) => ({ ...current, open: current.stage !== "none" }));
    };
    window.addEventListener(SHOW_UPDATE_EVENT, reopen);

    return () => {
      window.removeEventListener(SHOW_UPDATE_EVENT, reopen);
      offAvailable();
      offProgress();
      offDownloaded();
      offError();
    };
  }, [isElectron]);

  const visible = isElectron && state.open;

  useEffect(() => {
    setUpdateStatus(state.stage === "downloading" ? `Downloading ${state.progress}%` : state.stage === "ready" ? "Restart to update" : "");
  }, [state.stage, state.progress]);

  // Focus moves to the primary action on open, or to Close on the success card, and goes back
  // to where the person was when the modal closes.
  useEffect(() => {
    if (!visible) return;
    restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      const target = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (target && target.isConnected) target.focus();
    };
  }, [visible]);

  useEffect(() => {
    if (visible && state.stage !== "downloading") primaryRef.current?.focus();
  }, [visible, state.stage]);

  const close = useCallback(() => {
    dismissed.current = state.version;
    setState((current) => ({ ...current, open: false }));
  }, [state.version]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, close]);

  async function downloadUpdate() {
    const api = window.electronAPI;
    if (!api || savingRef.current || state.stage !== "available") return;
    savingRef.current = true;
    setSaving(true);
    setState((current) => ({ ...current, stage: "downloading", open: false, progress: 0, error: "" }));
    try {
      await api.startUpdate();
    } catch {
      setState((current) => ({
        ...current,
        stage: "available",
        open: true,
        progress: 0,
        error: "The update could not be started. Please try again.",
      }));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleOverlayClick(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) close();
  }

  if (!visible) return null;

  const { stage, version, notes, error } = state;
  const percent = clampPercent(state.progress);

  if (stage === "ready") {
    return (
      <div
        className="update-overlay fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[rgba(0,0,0,0.34)] p-4"
        onClick={handleOverlayClick}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-modal-title"
          aria-describedby="update-modal-description"
          className={`${CARD_SHELL} px-8 pb-8 pt-10 text-center`}
        >
          <div aria-hidden="true" className="mx-auto grid size-[120px] place-items-center rounded-full bg-[#E3EAFF]">
            <span className="grid size-[72px] place-items-center rounded-full bg-[#4775FF] text-white">
              <Check size={30} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            </span>
          </div>
          <h2 id="update-modal-title" className="mt-5 text-[25px] font-medium leading-[1.2] tracking-[-0.01em] text-[#111111]">
            Restart to finish updating
          </h2>
          <p id="update-modal-description" className="mx-auto mt-3 max-w-[400px] text-[15px] leading-5 text-[#4B5563]">
            {version ? `Version ${version}` : "The update"} is downloaded. Restart Counter to use it. If you choose Later, it installs when you close the app.
          </p>
          <div className="mt-6 flex items-center gap-2.5">
            <button type="button" onClick={close} className={SECONDARY_BUTTON}>Later</button>
            <button ref={primaryRef} type="button" className={PRIMARY_BUTTON} onClick={() => window.electronAPI?.installUpdate()}>
              <RefreshCw size={15} strokeWidth={2.5} />
              Restart now
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (stage === "downloading") {
    return (
      <div
        className="update-overlay fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[rgba(0,0,0,0.34)] p-4"
        onClick={handleOverlayClick}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-modal-title"
          aria-describedby="update-modal-description"
          className={`${CARD_SHELL} p-6 sm:p-8`}
        >
        <div className="flex items-start justify-between gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#E3EAFF] text-[#4775FF]">
            <RefreshCw size={21} strokeWidth={2.25} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          </span>
          <button type="button" onClick={close} aria-label="Close, keep downloading" className={CLOSE_BUTTON}>
            <X size={16} />
          </button>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <h2 id="update-modal-title" className="text-[19px] font-semibold tracking-[-0.015em] text-[#111111]">
            Downloading update
          </h2>
          {version && (
            <span className="rounded-full bg-[#EEF3FF] px-2 py-0.5 text-[11px] font-semibold text-[#4775FF] tabular-nums">
              v{version}
            </span>
          )}
        </div>
        <p id="update-modal-description" className="mt-1.5 text-[13px] leading-relaxed text-[#4B5563]">
          Fetching {BRAND} {version ? `v${version}` : "update"} in the background. You can keep selling while it downloads.
        </p>
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between text-[12px]">
            <span className="text-[#6B7280]">Downloading…</span>
            <span className="font-semibold tabular-nums text-[#111111]">{percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Update download progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 w-full overflow-hidden rounded-full bg-[#EEF1F6]"
          >
            <div
              className="relative h-full overflow-hidden rounded-full bg-[#4775FF] transition-[width] duration-300 ease-out"
              style={{ width: `${percent}%` }}
            >
              <span aria-hidden className="update-progress-shine" />
            </div>
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-[#6B7280]">
            You can close this. We&apos;ll ask you to restart once the download finishes.
          </p>
        </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className="update-overlay fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[rgba(0,0,0,0.34)] p-4"
      onClick={handleOverlayClick}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        aria-describedby="update-modal-description"
        className={`${CARD_SHELL} p-6 sm:p-8`}
      >
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#E3EAFF] text-[#4775FF]">
          <Sparkles size={21} strokeWidth={2.25} aria-hidden="true" />
        </span>
        <button type="button" onClick={close} aria-label="Remind me later" className={CLOSE_BUTTON}>
          <X size={16} />
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <h2 id="update-modal-title" className="text-[19px] font-semibold tracking-[-0.015em] text-[#111111]">
          Update available
        </h2>
        {version && (
          <span className="rounded-full bg-[#EEF3FF] px-2 py-0.5 text-[11px] font-semibold text-[#4775FF] tabular-nums">
            v{version}
          </span>
        )}
      </div>

      <p id="update-modal-description" className="mt-1.5 text-[13px] leading-relaxed text-[#4B5563]">
        A new version of {BRAND} is ready to install. Download it now and choose when to restart.
      </p>

      {notes ? (
        <div className="mt-4 rounded-[12px] border border-[#EEF1F6] bg-[#F8FAFC] p-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">What&apos;s new</div>
          <p className="max-h-28 overflow-y-auto whitespace-pre-line pr-1 text-[13px] leading-relaxed text-[#374151]">{notes}</p>
        </div>
      ) : (
        <div className="mt-4 rounded-[12px] border border-[#EEF1F6] bg-[#F8FAFC] px-3 py-2.5 text-[13px] leading-relaxed text-[#4B5563]">
          Includes the latest improvements, performance fixes and reliability updates.
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-[12px] leading-relaxed text-red-700">
          {error}
        </p>
      )}

      <div className="mt-6 flex items-center gap-2.5">
        <button type="button" onClick={close} className={SECONDARY_BUTTON}>
          Remind Me Later
        </button>
        <button
          ref={primaryRef}
          type="button"
          onClick={downloadUpdate}
          disabled={saving}
          aria-busy={saving || undefined}
          className={PRIMARY_BUTTON}
        >
          <Download size={15} strokeWidth={2.5} />
          Download Update
        </button>
      </div>
      </section>
    </div>
  );
}
