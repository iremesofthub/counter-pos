"use client";

import { ArrowBigUp, ArrowBigUpDash, Check, ChevronDown, CornerDownLeft, Delete, ArrowRight, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { DIGITS, LETTER_ROWS, SYMBOL_ROWS, backspaceAt, insertAt, keyboardFor, numberValue, typeNumber, type KeyboardKind } from "./keyboard";
import { keyboardTurnedOff } from "./keyboard-pref";
import { loadSoundEnabled, playKeySound, saveSoundEnabled, type KeySoundKind } from "./key-sounds";

type Field = HTMLInputElement | HTMLTextAreaElement;
type Target = { field: Field; kind: KeyboardKind };
type Shift = "off" | "once" | "lock";

/** A phone's own keyboard is better than ours on a phone, such as a customer's on the table menu. */
function onPhone() {
  return window.matchMedia("(pointer: coarse)").matches && Math.min(window.screen.width, window.screen.height) < 600;
}

// The field's own inputmode, remembered while ours replaces it.
const ownInputMode = new WeakMap<Element, string | null>();

function fieldAt(node: EventTarget | null): Target | null {
  const element = node instanceof Element ? node.closest("input, textarea, label") : null;
  const field = element instanceof HTMLLabelElement ? element.control : element;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return null;
  if (field.disabled || field.readOnly) return null;
  const inputMode = ownInputMode.has(field) ? ownInputMode.get(field) : field.getAttribute("inputmode");
  const kind = keyboardFor(
    { tag: field.tagName, type: field.type, inputMode: inputMode ?? "", step: field.getAttribute("step") ?? undefined, min: field.getAttribute("min") ?? undefined },
    field.getAttribute("autocapitalize") ?? "",
  );
  return kind && { field, kind };
}

/** Stops the system's keyboard from opening over ours. */
function quiet(field: Field) {
  if (!ownInputMode.has(field)) ownInputMode.set(field, field.getAttribute("inputmode"));
  field.setAttribute("inputmode", "none");
}

function restore(field: Field) {
  if (!ownInputMode.has(field)) return;
  const own = ownInputMode.get(field);
  if (own == null) field.removeAttribute("inputmode");
  else field.setAttribute("inputmode", own);
  ownInputMode.delete(field);
}

/** Sets a value the way typing would, so React's onChange runs. */
function write(field: Field, value: string) {
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The text fields of the same form, in order, to step through with "Next". */
function formFields(field: Field): Field[] {
  if (!field.form) return [field];
  return [...field.form.elements].filter((element): element is Field => fieldAt(element)?.field === element);
}

const label = (field: Field) =>
  field.getAttribute("aria-label") || field.labels?.[0]?.textContent?.trim() || field.getAttribute("placeholder") || "";

/** One key. It types on press, not on release, so fast typing keeps up. */
function Key({ name, onPress, className = "", ...props }: ComponentProps<"button"> & { name: string; onPress: () => void }) {
  return (
    <button {...props} type="button" aria-label={name} tabIndex={-1} className={`osk-key ${className}`}
      onPointerDown={(e) => { if (e.button === 0) onPress(); }}
      // A screen reader or keyboard press has no pointerdown.
      onClick={(e) => { if (e.detail === 0) onPress(); }} />
  );
}

/** A key that types what it shows. */
function Char({ value, onType, className }: { value: string; onType: (value: string) => void; className?: string }) {
  return <Key name={value} className={className} onPress={() => onType(value)}>{value}</Key>;
}

/**
 * The on-screen keyboard for touch screens. It is mounted once and opens whenever someone taps a
 * field that is typed into, anywhere in the app.
 */
export function TouchKeyboard() {
  const [target, setTarget] = useState<Target | null>(null);
  const [shift, setShift] = useState<Shift>("off");
  const [symbols, setSymbols] = useState(false);
  const [preview, setPreview] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const current = useRef<Field | null>(null);
  // What has been typed into a number field; see numberValue.
  const draft = useRef("");
  const lastShiftTap = useRef(0);
  const repeat = useRef<number | undefined>(undefined);

  const close = useCallback(() => {
    window.clearTimeout(repeat.current);
    if (current.current) restore(current.current);
    current.current = null;
    setTarget(null);
  }, []);

  const open = useCallback((next: Target) => {
    if (current.current === next.field) return;
    if (current.current) restore(current.current);
    current.current = next.field;
    quiet(next.field);
    draft.current = next.field.value;
    setPreview(next.field.value);
    setSymbols(false);
    setShift(next.kind.mode === "text" && next.kind.autoShift && !next.field.value && !/search/i.test(label(next.field)) ? "once" : "off");
    setSoundOn(loadSoundEnabled());
    setTarget(next);
  }, []);

  useEffect(() => {
    // Before focus, so the system keyboard never gets the chance to show.
    const down = (e: PointerEvent) => {
      if (root.current?.contains(e.target as Node) || onPhone() || keyboardTurnedOff()) return;
      const found = fieldAt(e.target);
      if (found) quiet(found.field);
    };
    // A tap opens it; focus set by the page itself (autofocus) does not.
    const click = (e: MouseEvent) => {
      if (root.current?.contains(e.target as Node) || onPhone() || keyboardTurnedOff() || e.detail === 0) return;
      const found = fieldAt(e.target);
      if (!found) return;
      if (document.activeElement !== found.field) found.field.focus();
      open(found);
    };
    const focusIn = (e: FocusEvent) => {
      if (!current.current || e.target === current.current || root.current?.contains(e.target as Node)) return;
      const found = fieldAt(e.target);
      if (found) open(found);
      else close();
    };
    const focusOut = () => {
      window.setTimeout(() => {
        const field = current.current;
        if (!field || document.activeElement === field || root.current?.contains(document.activeElement)) return;
        if (!fieldAt(document.activeElement)) close();
      });
    };
    // Typing on a real keyboard or a scanner: keep the preview in step.
    const input = (e: Event) => {
      if (e.target === current.current && current.current) setPreview(current.current.value);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("click", click, true);
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", focusOut);
    document.addEventListener("input", input);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("click", click, true);
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", focusOut);
      document.removeEventListener("input", input);
    };
  }, [open, close]);

  // Make room: the page and any dialog end where the keyboard begins, and the field stays in view.
  useLayoutEffect(() => {
    const panel = root.current;
    if (!target || !panel) return;
    const html = document.documentElement;
    const fit = () => {
      html.style.setProperty("--osk-height", `${panel.offsetHeight}px`);
      html.dataset.osk = "open";
    };
    fit();
    const frame = requestAnimationFrame(() => {
      // The keyboard covers the bottom of the window, so ask for that much room under the field.
      const { style } = target.field;
      style.scrollMarginBottom = `${panel.offsetHeight + 12}px`;
      target.field.scrollIntoView({ block: "nearest" });
      style.scrollMarginBottom = "";
    });
    const resize = new ResizeObserver(fit);
    resize.observe(panel);
    // The field can leave the page (a dialog closing) without ever losing focus.
    const gone = new MutationObserver(() => { if (!target.field.isConnected || target.field.disabled) close(); });
    gone.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      gone.disconnect();
      delete html.dataset.osk;
      html.style.removeProperty("--osk-height");
    };
  }, [target, close]);

  if (!target) return null;
  const { field, kind } = target;
  const isNumber = field.type === "number";
  const secret = field.type === "password";

  function sound(name: KeySoundKind) {
    playKeySound(name, soundOn);
  }

  function selection() {
    // Email and number inputs do not report a caret, so keys go at the end.
    const start = field.selectionStart ?? field.value.length;
    return [start, field.selectionEnd ?? start] as const;
  }

  function put(value: string, caret: number) {
    write(field, value);
    setPreview(field.value);
    if (field.selectionStart !== null) {
      const at = Math.min(caret, field.value.length);
      field.setSelectionRange(at, at);
    }
  }

  function putNumber(next: string) {
    draft.current = next;
    write(field, numberValue(next));
    setPreview(next);
  }

  /** The draft, unless something else has changed the field since it was written. */
  function numberDraft() {
    return Number(numberValue(draft.current)) === Number(field.value) && (field.value !== "") === (numberValue(draft.current) !== "")
      ? draft.current : field.value;
  }

  function type(text: string) {
    sound("char");
    if (isNumber) return putNumber(typeNumber(numberDraft(), text));
    const [start, end] = selection();
    const cased = shift === "off" ? text : text.toUpperCase();
    if (field.maxLength >= 0 && field.value.length - (end - start) + cased.length > field.maxLength) return;
    const next = insertAt(field.value, start, end, cased);
    put(next.value, next.caret);
    if (shift === "once") setShift("off");
  }

  function erase() {
    sound("delete");
    if (isNumber) return putNumber(numberDraft().slice(0, -1));
    const [start, end] = selection();
    const next = backspaceAt(field.value, start, end);
    put(next.value, next.caret);
  }

  function stopRepeat() {
    window.clearTimeout(repeat.current);
  }

  /** Holding delete keeps deleting. */
  function holdErase() {
    erase();
    stopRepeat();
    const again = () => { erase(); repeat.current = window.setTimeout(again, 70); };
    repeat.current = window.setTimeout(again, 450);
  }

  function tapShift() {
    sound("caps");
    const now = performance.now();
    const double = now - lastShiftTap.current < 350;
    lastShiftTap.current = now;
    setShift(double ? "lock" : shift === "off" ? "once" : "off");
  }

  const fields = formFields(field);
  const following = fields[fields.indexOf(field) + 1];
  const multiline = kind.mode === "text" && kind.multiline;
  const enterName = following ? "Next" : field.type === "search" || /search/i.test(label(field)) ? "Search" : "Done";

  function hide() {
    close();
    field.blur();
  }

  function enter() {
    sound("return");
    if (following) {
      following.focus();
      return open(fieldAt(following)!);
    }
    const allowed = field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
    const form = field.form;
    hide();
    // A form with one field is sent by Enter; a longer one has its own button.
    if (allowed && form && fields.length === 1) form.requestSubmit();
  }

  const cased = (v: string) => (shift === "off" ? v : v.toUpperCase());
  const erasing = (className = "") => (
    <Key name="Delete" className={`osk-key-dark ${className}`} onPress={holdErase}
      onPointerUp={stopRepeat} onPointerLeave={stopRepeat} onPointerCancel={stopRepeat}><Delete size={24} /></Key>
  );
  const enterKey = (className = "") => (
    <Key name={enterName} className={`osk-key-accent ${className}`} onPress={enter}>
      {following ? <ArrowRight size={20} /> : <Check size={20} />}<span>{enterName}</span>
    </Key>
  );
  const newLine = () => { const [start, end] = selection(); sound("return"); const next = insertAt(field.value, start, end, "\n"); put(next.value, next.caret); };

  return (
    <div ref={root} className="osk" role="group" aria-label="On-screen keyboard"
      // Keys must never take focus away from the field.
      onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      <div className={`mx-auto w-full ${kind.mode === "pad" ? "max-w-[460px]" : "max-w-[1040px]"}`}>
        <div className="mb-2 flex items-center gap-3">
          <div className="flex min-w-0 flex-1 items-baseline gap-2 rounded-lg border border-line bg-surface px-3 py-2" aria-hidden="true">
            <span className="max-w-[40%] shrink-0 truncate text-xs font-medium text-muted">{label(field)}</span>
            <span className="flex min-w-0 flex-1 justify-end overflow-hidden whitespace-pre text-lg font-semibold">
              <span className="shrink-0">{secret ? "•".repeat(preview.length) : preview.replace(/\n/g, " ↵ ")}</span>
              <span className="ml-px w-0.5 shrink-0 self-stretch bg-accent" />
            </span>
          </div>
          <button type="button" tabIndex={-1} className="btn size-11 shrink-0 !p-0" aria-label={soundOn ? "Mute key sounds" : "Turn on key sounds"}
            onClick={() => { saveSoundEnabled(!soundOn); setSoundOn(!soundOn); }}>
            {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button type="button" tabIndex={-1} className="btn size-11 shrink-0 !p-0" aria-label="Hide keyboard" onClick={hide}>
            <ChevronDown size={22} />
          </button>
        </div>

        {kind.mode === "pad" ? (
          <div className="grid grid-cols-4 gap-2">
            <div className="col-span-3 grid grid-cols-3 gap-2">
              {DIGITS.slice(0, 9).map((d) => <Char key={d} value={d} onType={type} />)}
              {kind.minus ? <Key name="Minus" className="osk-key-dark" onPress={() => type("-")}>−</Key>
                : kind.plus ? <Char value="+" onType={type} className="osk-key-dark" /> : <span />}
              {<Char value="0" onType={type} />}
              {kind.decimal ? <Key name="Decimal point" className="osk-key-dark" onPress={() => type(".")}>.</Key> : <span />}
            </div>
            <div className="grid grid-rows-[1fr_1fr] gap-2">
              {erasing("!h-full")}
              {enterKey("!h-full flex-col")}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="osk-row">
              {DIGITS.map((d) => <Char key={d} value={d} onType={type} className="osk-key-digit" />)}
              {erasing("flex-[1.6]")}
            </div>
            {symbols ? (
              <>
                {SYMBOL_ROWS.map((row, i) => (
                  <div key={i} className="osk-row">
                    {row.map((v) => <Char key={v} value={v} onType={type} />)}
                    {i === 2 && multiline && <Key name="New line" className="osk-key-dark flex-[2]" onPress={newLine}><CornerDownLeft size={22} /></Key>}
                  </div>
                ))}
              </>
            ) : (
              <>
                <div className="osk-row">{LETTER_ROWS[0].map((v) => <Char key={v} value={cased(v)} onType={type} />)}</div>
                <div className="osk-row">
                  <span className="flex-[0.4]" />
                  {LETTER_ROWS[1].map((v) => <Char key={v} value={cased(v)} onType={type} />)}
                  {multiline ? <Key name="New line" className="osk-key-dark flex-[1.4]" onPress={newLine}><CornerDownLeft size={22} /></Key> : <span className="flex-[0.4]" />}
                </div>
                <div className="osk-row">
                  <Key name="Shift" aria-pressed={shift !== "off"} onPress={tapShift}
                    className={`flex-[1.6] ${shift === "off" ? "osk-key-dark" : "osk-key-accent"}`}>
                    {shift === "lock" ? <ArrowBigUpDash size={24} /> : <ArrowBigUp size={24} />}
                  </Key>
                  {LETTER_ROWS[2].map((v) => <Char key={v} value={cased(v)} onType={type} />)}
                  {[",", "."].map((v) => <Char key={v} value={v} onType={type} />)}
                </div>
              </>
            )}
            <div className="osk-row">
              <Key name={symbols ? "Letters" : "Symbols"} className="osk-key-dark flex-[1.6] !text-base" onPress={() => { sound("caps"); setSymbols(!symbols); }}>
                {symbols ? "ABC" : "#+="}
              </Key>
              {kind.extras !== "plain" && <Char value="@" onType={type} />}
              {kind.extras === "url" && <Char value="/" onType={type} />}
              <Key name="Space" className="flex-[5]" onPress={() => type(" ")}><span className="h-1 w-16 rounded-full bg-line" /></Key>
              {kind.extras !== "plain" && <Char value=".com" onType={type} className="flex-[1.3] !text-base" />}
              {<Char value="-" onType={type} />}
              {enterKey("flex-[2.2]")}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
