import { TriangleAlert } from "lucide-react";
import { longDate, type CloseSheet } from "./logic";

/** The warning for a second save on the same day. It only closes: nothing is saved. */
export function AlreadySaved({ sheet, onClose }: { sheet: CloseSheet; onClose: () => void }) {
  const time = new Date(sheet.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/40 p-4" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="already-saved" className="card w-full max-w-md space-y-3 p-5">
        <h2 id="already-saved" className="flex items-center gap-2 text-lg font-semibold text-warn"><TriangleAlert size={20} />Already saved today</h2>
        <p>{sheet.data.by} saved the sheet for {longDate(sheet.data.date)} at {time}. A day can be saved only once, so nothing was saved now.</p>
        <p className="text-muted">If a number is wrong, tell your manager.</p>
        <div className="flex justify-end">
          <button type="button" className="btn btn-primary" autoFocus onClick={onClose}>OK</button>
        </div>
      </div>
    </div>
  );
}
