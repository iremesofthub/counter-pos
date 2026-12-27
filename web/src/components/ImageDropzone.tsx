"use client";

import { Check, CircleAlert, CloudUpload, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { DragEvent } from "react";
import { toPhoto } from "@/lib/photo";
import { PICTURE_HOST } from "@/lib/pictures";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function hasDraggedFiles(event: DragEvent<HTMLElement>) {
  return !!event.dataTransfer && Array.from(event.dataTransfer.types).includes("Files");
}

/**
 * Drag-and-drop image picker shared by the business logo, stock photos and menu items.
 * The preview data URL stays controlled by the parent.
 */
export function ImageDropzone({
  label,
  optional = false,
  hint = "Square images work best",
  noun = "image",
  target,
  value,
  onChange,
  transform = toPhoto,
  disabled = false,
  changed,
  changedText = "Preview updated. Press Save to apply it.",
  statusLabel = "Image added",
  description = "Drop a new image to replace it.",
  releaseText = "Release to add it",
}: {
  label: string;
  optional?: boolean;
  hint?: string;
  noun?: string;
  target?: string;
  value: string;
  onChange: (value: string) => void;
  /** Turns the picked file into the stored data URL; the logo crops its empty sides. */
  transform?: (file: File) => Promise<string>;
  disabled?: boolean;
  /** Pass true/false to show the Saved/Unsaved badge; leave unset in modals that only save on submit. */
  changed?: boolean;
  changedText?: string;
  statusLabel?: string;
  description?: string;
  releaseText?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const labelId = useId();
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const locked = disabled || busy;

  async function takeFile(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) {
      setError("That file is not an image. Choose a PNG, JPG or WebP file.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("That image is over 10 MB. Choose a smaller file.");
      return;
    }
    setBusy(true);
    try {
      onChange(await transform(file));
    } catch {
      setError("That picture could not be read. Try a PNG, JPG or WebP under 10 MB.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function browse() {
    if (!locked) inputRef.current?.click();
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    if (!locked) setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = locked ? "none" : "copy";
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!dragging) return;
    // Moving over a child fires dragleave on the shell; only clear the state once the pointer is truly outside it.
    const rect = event.currentTarget.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x <= rect.left || x >= rect.right || y <= rect.top || y >= rect.bottom) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    if (locked) return;
    void takeFile(event.dataTransfer.files?.[0]);
  }

  const shellState = dragging
    ? "border-accent bg-accent/10 ring-4 ring-accent/10"
    : "border-line bg-tint/60";
  const wellState = dragging
    ? "cursor-copy border-accent bg-accent/5"
    : busy
      ? "cursor-wait border-accent/60 bg-surface/85"
      : `border-line bg-surface/85${disabled ? "" : " hover:border-accent/60 hover:bg-accent/5 active:bg-accent/10"}`;
  const iconState = dragging
    ? "bg-accent text-accent-contrast"
    : `bg-accent/10 text-link${disabled || busy ? "" : " group-hover:bg-accent group-hover:text-accent-contrast"}`;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span id={labelId} className="font-medium">
          {label}
          {optional && <span className="ml-1.5 text-xs font-normal text-muted">Optional</span>}
        </span>
        <span id={hintId} className="text-xs text-muted">{hint}</span>
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1}
        disabled={disabled} aria-labelledby={labelId} aria-describedby={hintId}
        onChange={(event) => void takeFile(event.target.files?.[0])} />
      <div onDragEnter={handleDragEnter} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}
        aria-disabled={disabled || undefined}
        className={`rounded-xl border p-1.5 transition-[border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transition-none ${shellState}`}>
        {value ? (
          <div className={`flex flex-col gap-4 rounded-[10px] border border-dashed p-4 transition-colors duration-150 ease-out motion-reduce:transition-none sm:flex-row sm:items-center ${dragging ? "border-accent bg-accent/5" : "border-line bg-surface/85"}`}>
            <div className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from this device, or an already shrunk hosted picture */}
              <img src={value} crossOrigin={value.startsWith(PICTURE_HOST) ? "anonymous" : undefined} alt={`${label} preview`} className="max-h-full max-w-full object-contain" />
              {busy && (
                <span className="absolute inset-0 grid place-items-center bg-white/85 text-link">
                  <LoaderCircle size={24} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold leading-5">{statusLabel}</span>
                {typeof changed === "boolean" && (changed ? (
                  <span className="inline-flex items-center rounded-full bg-warn/10 px-2 py-0.5 text-[11px] font-medium leading-4 text-warn">Unsaved</span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-ok/10 px-2 py-0.5 text-[11px] font-medium leading-4 text-ok">
                    <Check size={11} strokeWidth={2.5} aria-hidden="true" />Ready
                  </span>
                ))}
              </div>
              <p className="mt-1 max-w-[52ch] text-xs leading-5 text-muted">
                {busy
                  ? `Preparing your new ${noun}…`
                  : dragging
                    ? `Release to replace your current ${noun}.`
                    : changed
                      ? changedText
                      : description}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={browse} disabled={locked}
                  className="btn min-h-9 px-3 text-[13px] transition-colors duration-150 ease-out hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none">
                  <RefreshCw size={14} aria-hidden="true" />Change {noun}
                </button>
                <button type="button" onClick={() => { setError(""); onChange(""); }} disabled={locked}
                  className="btn min-h-9 border-transparent px-3 text-[13px] text-muted transition-colors duration-150 ease-out hover:bg-bad/10 hover:text-bad focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none">
                  <Trash2 size={14} aria-hidden="true" />Remove {noun}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button type="button" onClick={browse} disabled={disabled} aria-busy={busy} aria-disabled={busy || undefined}
            className={`group flex min-h-[184px] w-full flex-col items-center justify-center rounded-[10px] border border-dashed px-5 py-6 text-center transition-[border-color,background-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none ${wellState}`}>
            <span className={`grid size-11 place-items-center rounded-full transition-colors duration-150 ease-out motion-reduce:transition-none ${iconState}`}>
              {busy
                ? <LoaderCircle size={22} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                : <CloudUpload size={22} strokeWidth={1.75} aria-hidden="true" />}
            </span>
            <span className="mt-3 text-[15px] font-semibold leading-6 tracking-[-0.01em] text-text">
              {busy ? `Preparing your ${noun}…` : dragging
                ? `Drop your ${noun} here`
                : <>Drag &amp; drop your {noun}, or <span className="text-link underline decoration-link/50 decoration-2 underline-offset-4 group-hover:decoration-link">browse</span></>}
            </span>
            <span className="mt-1 text-xs leading-5 text-muted">
              {dragging
                ? releaseText
                : busy
                  ? "Optimising the image for your devices"
                  : "PNG, JPG or WebP · up to 10 MB"}
            </span>
            {target && !busy && !dragging && (
              <span className="mt-5 flex w-full max-w-[300px] items-center gap-3 text-[11px] leading-4 text-muted">
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
                <span>Upload to: <span className="font-medium text-text">{target}</span></span>
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </span>
            )}
          </button>
        )}
        {error && (
          <p role="alert" className="mx-2 mb-1 mt-2 flex items-start gap-1.5 text-xs font-medium leading-5 text-bad">
            <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{error}
          </p>
        )}
      </div>
    </div>
  );
}
