"use client";

import { CalendarDays, ChevronDown, type LucideIcon } from "lucide-react";
import { useId, useRef } from "react";
import { BUSINESS } from "@/lib/brand";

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

/** A date or month; the calendar button opens the picker, the field itself stays typeable. */
export function DateField({ dense = false, invalid, className, inputClassName = "", ...props }: Omit<FieldProps, "icon">) {
  const ref = useRef<HTMLInputElement>(null);
  const openPicker = () => {
    const input = ref.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  };

  return (
    <FieldFrame disabled={props.disabled} invalid={invalid} dense={dense} className={className}
      trailing={
        <button type="button" tabIndex={-1} aria-hidden="true" disabled={props.disabled} onClick={openPicker}
          className="mr-1 grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-tint hover:text-text disabled:cursor-not-allowed">
          <CalendarDays size={16} strokeWidth={1.75} />
        </button>
      }>
      <input ref={ref} {...props} type={props.type ?? "date"}
        className={control(dense, undefined, `pr-1 tabular-nums [&::-webkit-calendar-picker-indicator]:hidden ${inputClassName}`)} />
    </FieldFrame>
  );
}
