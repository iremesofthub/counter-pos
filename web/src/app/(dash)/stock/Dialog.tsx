"use client";

import { useState } from "react";

/** Modal form shell: saves, shows the error if saving throws, closes on success. */
export function Dialog({ title, wide, onSave, onClose, children }: {
  title: string; wide?: boolean; onSave: (form: FormData) => Promise<unknown>; onClose: () => void; children: React.ReactNode;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave(new FormData(e.currentTarget));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form role="dialog" aria-label={title} className={`card max-h-[90vh] w-full space-y-3 overflow-y-auto p-4 ${wide ? "max-w-2xl" : "max-w-md"}`} onSubmit={submit}>
        <h2 className="text-lg font-semibold">{title}</h2>
        {children}
        {error && <p role="alert" className="text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Save</button>
        </div>
      </form>
    </div>
  );
}
