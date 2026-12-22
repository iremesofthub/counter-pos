"use client";

import { CalendarDays, ChevronDown, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BUSINESS } from "@/lib/brand";
import { formatDisplay, parseValue, type DateMode } from "@/lib/date-picker";
import { primeFeedback } from "@/lib/feedback";
import { DateWheelPanel } from "./DateWheel";

/**
 * The shell every field shares: a hairline border, an optional leading icon that says what
 * the field holds, a focus ring, and an optional unit suffix on the right.
 */
export function FieldFrame({ icon: Icon, suffix, suffixId, trailing, disabled, invalid = false, dense = false, className = "", children }: {
  icon?: LucideIcon;
  suffix?: string;
  suffixId?: string;
  trailing?: React.ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  dense?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`group relative flex items-center rounded-lg border transition-[border-color,box-shadow,background-color] duration-150 ease-out motion-reduce:transition-none ${dense ? "min-h-9" : "min-h-11"} ${
      invalid
        ? "border-bad bg-surface focus-within:border-bad focus-within:ring-4 focus-within:ring-bad/15"
        : `border-line bg-surface focus-within:border-link focus-within:ring-4 focus-within:ring-link/15 ${disabled ? "bg-tint/50" : "hover:border-muted/40"}`
    } ${className}`}>
      {Icon && (
        <Icon size={16} strokeWidth={1.75} aria-hidden="true"
          className={`pointer-events-none absolute left-3 transition-colors duration-150 ease-out motion-reduce:transition-none ${invalid ? "text-bad" : "text-muted group-focus-within:text-link"}`} />
      )}
      {children}
      {suffix && (
        <>
          <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line" />
          <span id={suffixId} className="shrink-0 pl-2 pr-3 text-xs font-medium text-muted">{suffix}</span>
        </>
      )}
      {trailing}
    </div>
  );
}

/** The one class string every control inside a frame uses. */
function control(dense: boolean, icon: LucideIcon | undefined, extra = "") {
  return `min-w-0 flex-1 bg-transparent text-text outline-none placeholder:text-muted/65 disabled:cursor-not-allowed ${dense ? "py-1.5 text-sm" : "py-2.5 text-base"} ${icon ? "pl-9" : "pl-3"} ${extra}`;
}

/** A label above a control, with an optional hint below it. */
export function Field({ label, hint, optional, className = "", children }: {
  label: string; hint?: string; optional?: boolean; className?: string; children: React.ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 flex items-baseline gap-1.5 text-[13px] font-medium leading-5">
        {label}
        {optional && <span className="text-xs font-normal text-muted">Optional</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs leading-5 text-muted">{hint}</span>}
    </label>
  );
}

type FieldProps = React.ComponentProps<"input"> & {
  icon?: LucideIcon; dense?: boolean; invalid?: boolean; inputClassName?: string;
};

/** Free text, with an icon naming the kind of value expected. */
export function TextField({ icon, dense = false, invalid, className, inputClassName = "", ...props }: FieldProps) {
  return (
    <FieldFrame icon={icon} disabled={props.disabled} invalid={invalid} dense={dense} className={className}>
      <input {...props} className={control(dense, icon, `pr-3 ${inputClassName}`)} />
    </FieldFrame>
  );
}

/** A quantity; the unit lives in the field as a suffix, so the label stays short. */
export function NumberField({ icon, suffix, dense = false, invalid, className, inputClassName = "", ...props }: FieldProps & { suffix?: string }) {
  const suffixId = useId();
  return (
    <FieldFrame icon={icon} suffix={suffix} suffixId={suffixId} disabled={props.disabled} invalid={invalid} dense={dense} className={className}>
      <input {...props} type="number" inputMode={props.step === "1" ? "numeric" : "decimal"}
        aria-describedby={props["aria-describedby"] ?? (suffix ? suffixId : undefined)}
        className={control(dense, icon, `pr-2 tabular-nums ${inputClassName}`)} />
    </FieldFrame>
  );
}

/** A price or an amount of money; the currency is shown in the field, never in the label. */
export function MoneyField({ suffix = BUSINESS.currency, ...props }: FieldProps & { suffix?: string }) {
  return <NumberField {...props} suffix={suffix} />;
}

/** A choice from a list, drawn as a text field with a chevron so forms read as one column. */
export function SelectField({ icon, dense = false, invalid, className, inputClassName = "", children, ...props }: React.ComponentProps<"select"> & {
  icon?: LucideIcon; dense?: boolean; invalid?: boolean; inputClassName?: string;
}) {
  return (
    <FieldFrame icon={icon} disabled={props.disabled} invalid={invalid} dense={dense} className={className}>
      <select {...props} className={control(dense, icon, `appearance-none pr-9 ${props.disabled ? "cursor-not-allowed" : "cursor-pointer"} ${inputClassName}`)}>
        {children}
      </select>
      <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute right-3 text-muted" />
    </FieldFrame>
  );
}

const PANEL_W = 320;
const PANEL_H = 244;

export type DateFieldProps = {
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  mode?: DateMode;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  dense?: boolean;
  invalid?: boolean;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  clearable?: boolean;
  id?: string;
  title?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

/** A date or month chosen on a wheel; a hidden input keeps the value so forms still read it. */
export function DateField({
  name, value, defaultValue = "", onChange, mode = "date", min, max, required, disabled,
  dense = false, invalid, className, inputClassName = "", placeholder, clearable = false,
  id, title, "aria-label": ariaLabel, "aria-describedby": ariaDescribedBy,
}: DateFieldProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const controlled = value !== undefined;
  const current = controlled ? value : inner;
  const parts = parseValue(current, mode);
  const display = parts ? formatDisplay(parts, mode) : "";
  const emptyText = placeholder ?? (mode === "month" ? "Pick a month" : "Pick a date");

  const close = useCallback(() => {
    setOpen(false);
    setPos(null);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  }, []);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 8;
    const width = Math.min(PANEL_W, window.innerWidth - gap * 2);
    const left = Math.max(gap, Math.min(rect.left, window.innerWidth - width - gap));
    let top = rect.bottom + gap;
    if (top + PANEL_H > window.innerHeight - gap && rect.top - gap - PANEL_H >= gap) top = rect.top - gap - PANEL_H;
    top = Math.max(gap, Math.min(top, Math.max(gap, window.innerHeight - PANEL_H - gap)));
    setPos({ left, top });
  }, []);

  // The panel floats above dialogs; if the page or dialog scrolls it follows the field, and the backdrop closes it.
  useEffect(() => {
    if (!open) return;
    const follow = (e: Event) => {
      const target = e.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      place();
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  function openPicker() {
    if (!triggerRef.current || disabled) return;
    primeFeedback();
    place();
    setOpen(true);
  }

  function commit(next: string) {
    if (!controlled) setInner(next);
    onChange?.(next);
    close();
  }

  return (
    <>
      <FieldFrame disabled={disabled} invalid={invalid} dense={dense} className={className}>
        {name && <input type="hidden" name={name} value={current} readOnly />}
        <button ref={triggerRef} id={id} type="button" disabled={disabled} title={title}
          aria-label={ariaLabel} aria-describedby={ariaDescribedBy} aria-haspopup="dialog" aria-expanded={open}
          data-required={required || undefined} onClick={openPicker}
          className={control(dense, undefined, `flex cursor-pointer items-center justify-between gap-2 pr-2 text-left tabular-nums disabled:cursor-not-allowed ${inputClassName}`)}>
          <span className={display ? "" : "text-muted/65"}>{display || emptyText}</span>
          <CalendarDays size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-muted" />
        </button>
      </FieldFrame>
      {open && createPortal(
        <>
          <div className="fixed inset-0 z-40" aria-hidden="true" onPointerDown={(e) => { e.preventDefault(); close(); }} />
          <DateWheelPanel panelRef={panelRef}
            style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}
            initialValue={current} mode={mode} min={min} max={max} clearable={clearable}
            onCancel={close} onDone={commit} />
        </>,
        document.body,
      )}
    </>
  );
}
