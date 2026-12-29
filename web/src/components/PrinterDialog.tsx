"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { PrinterForm } from "@/app/(dash)/settings/printer/PrinterForm";

/** This till's receipt printer, opened from the profile menu by someone who has no Settings page. */
export function PrinterDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Printer settings" className="fixed inset-0 z-30 overflow-y-auto bg-black/40 p-4">
      <div className="mx-auto max-w-xl space-y-2">
        <div className="flex justify-end">
          <button type="button" className="btn" onClick={onClose}><X size={16} />Close</button>
        </div>
        <PrinterForm slot="receipt" />
      </div>
    </div>,
    document.body,
  );
}
