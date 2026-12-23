"use client";

import { useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { money } from "@/lib/calc";
import type { CardDetails, PaymentMethod } from "@/lib/types";
import { NameKeyboard } from "./NameKeyboard";
import { backspaceAt, insertAt, type TextEdit } from "./name-keyboard";

export type PayDetails = {
  method: PaymentMethod;
  receivedBy?: string;
  card?: CardDetails;
};

const METHODS: [Exclude<PaymentMethod, "card">, string][] = [["cash", "Cash"], ["momo", "Mobile money"]];
const clean = (value: string) => value.trim() || undefined;

export function PayDialog({ total, busy, error, onPay, onClose }: {
  total: number; busy: boolean; error: string;
  onPay: (payment: PayDetails) => void; onClose: () => void;
}) {
  const [receivedBy, setReceivedBy] = useState("");
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [last4, setLast4] = useState("");
  const [auth, setAuth] = useState("");
  const [ref, setRef] = useState("");
  const nameWrapRef = useRef<HTMLLabelElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const keyboardRef = useRef<HTMLDivElement>(null);

  function editName(edit: (value: string, start: number, end: number) => TextEdit) {
    const input = nameInputRef.current;
    const start = input?.selectionStart ?? receivedBy.length;
    const end = input?.selectionEnd ?? start;
    const next = edit(receivedBy, start, end);
    setReceivedBy(next.value);
    // Put the caret back after React updates the value, so keys can insert in the middle of a name.
    requestAnimationFrame(() => {
      const current = nameInputRef.current;
      if (current && document.activeElement === current) current.setSelectionRange(next.caret, next.caret);
    });
  }

  function finishName() {
    setKeyboardOpen(false);
    nameInputRef.current?.blur();
  }

  function onBlur(e: FocusEvent<HTMLDivElement>) {
    if (!keyboardOpen) return;
    const next = e.relatedTarget as Node | null;
    if (next && (nameWrapRef.current?.contains(next) || keyboardRef.current?.contains(next))) return;
    setKeyboardOpen(false);
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!keyboardOpen) return;
    const target = e.target as Node;
    if (nameWrapRef.current?.contains(target) || keyboardRef.current?.contains(target)) return;
    setKeyboardOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Escape") return;
    if (keyboardOpen) {
      e.stopPropagation();
      setKeyboardOpen(false);
      return;
    }
    onClose();
  }

  function payCard() {
    const details: CardDetails = {
      ...(clean(last4) && { last4: clean(last4) }),
      ...(clean(auth) && { auth: clean(auth) }),
      ...(clean(ref) && { ref: clean(ref) }),
    };
    const card = Object.keys(details).length > 0 ? details : undefined;
    onPay({ method: "card", receivedBy: clean(receivedBy), ...(card && { card }) });
  }

  return (
    <div className="fixed inset-0 z-20 overflow-y-auto bg-black/40 p-4" onPointerDownCapture={onPointerDown} onKeyDown={onKeyDown}>
      <div className="flex min-h-full flex-col items-center justify-center gap-3" onBlur={onBlur}>
        <div role="dialog" aria-modal="true" aria-label="Payment" className="card w-full max-w-md space-y-4 p-4">
          <div className="flex justify-between text-xl font-semibold"><h2>Payment</h2><span>{money(total)}</span></div>
          <p className="text-sm text-muted">Choose how the customer paid to complete the sale and print the receipt.</p>
          <label ref={nameWrapRef} className="block space-y-1">
            <span className="font-medium">Received by <span className="text-xs font-normal text-muted">Optional</span></span>
            <input ref={nameInputRef} className="field" value={receivedBy} disabled={busy} placeholder="Name on the receipt" autoComplete="off"
              inputMode="none" autoCapitalize="off" spellCheck={false} aria-controls="pay-name-keyboard"
              onFocus={() => setKeyboardOpen(true)} onClick={() => { if (!busy) setKeyboardOpen(true); }}
              onChange={(e) => setReceivedBy(e.target.value)} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map(([value, label]) => (
              <button key={value} type="button" className="btn btn-primary min-h-12" disabled={busy}
                onClick={() => onPay({ method: value, receivedBy: clean(receivedBy) })}>{label}</button>
            ))}
            <button type="button" className="btn min-h-12" disabled={busy} aria-expanded={cardOpen} onClick={() => setCardOpen(true)}>Card</button>
          </div>
          {cardOpen && (
            <div className="space-y-3 rounded-lg border border-line p-3">
              <div className="text-sm font-medium">Card receipt details <span className="text-xs font-normal text-muted">Optional</span></div>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-xs text-muted">Last 4 digits</span>
                  <input className="field" inputMode="numeric" maxLength={4} value={last4} disabled={busy} autoComplete="off"
                    onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-muted">Auth #</span>
                  <input className="field" value={auth} disabled={busy} autoComplete="off" onChange={(e) => setAuth(e.target.value)} />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-muted">Ref #</span>
                  <input className="field" value={ref} disabled={busy} autoComplete="off" onChange={(e) => setRef(e.target.value)} />
                </label>
              </div>
              <button type="button" className="btn btn-primary min-h-12 w-full" disabled={busy} onClick={payCard}>Pay by card</button>
            </div>
          )}
          {error && <p role="alert" className="text-bad">{error}</p>}
          <div className="flex justify-end">
            <button type="button" className="btn min-h-12" disabled={busy} onClick={onClose}>Cancel</button>
          </div>
        </div>

        {keyboardOpen && (
          <NameKeyboard rootRef={keyboardRef}
            onInsert={(text) => editName((value, start, end) => insertAt(value, start, end, text))}
            onBackspace={() => editName(backspaceAt)}
            onReturn={finishName} />
        )}
      </div>
    </div>
  );
}
