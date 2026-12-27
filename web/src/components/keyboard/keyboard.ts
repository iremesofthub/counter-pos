// The on-screen keyboard's rules, kept free of React so they can be tested.

export type TextEdit = { value: string; caret: number };

/** Replaces the selected part of a value (or inserts at the caret) and returns the new caret. */
export function insertAt(value: string, start: number, end: number, text: string): TextEdit {
  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  return { value: value.slice(0, from) + text + value.slice(to), caret: from + text.length };
}

/** Deletes the selected text, or one character before the caret when nothing is selected. */
export function backspaceAt(value: string, start: number, end: number): TextEdit {
  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  if (to > from) return { value: value.slice(0, from) + value.slice(to), caret: from };
  if (from === 0) return { value, caret: 0 };
  // Step by code point so a surrogate pair is removed together.
  const previous = Array.from(value.slice(0, from)).at(-1) ?? "";
  const cut = from - previous.length;
  return { value: value.slice(0, cut) + value.slice(from), caret: cut };
}

export type FieldInfo = {
  tag: string;
  type: string;
  inputMode: string;
  step?: string;
  min?: string;
};

export type KeyboardKind =
  | { mode: "text"; extras: "plain" | "email" | "url"; multiline: boolean; autoShift: boolean }
  | { mode: "pad"; decimal: boolean; minus: boolean; plus: boolean };

const TEXT_TYPES = ["text", "search", "email", "url", "password", "tel", "number"];

/** Which keyboard a field needs, or null when it is not typed into (checkbox, date, file…). */
export function keyboardFor({ tag, type, inputMode, step, min }: FieldInfo, autoCapitalize = ""): KeyboardKind | null {
  if (tag === "TEXTAREA") return { mode: "text", extras: "plain", multiline: true, autoShift: autoCapitalize !== "off" };
  if (tag !== "INPUT" || !TEXT_TYPES.includes(type)) return null;
  if (type === "tel" || inputMode === "tel") return { mode: "pad", decimal: false, minus: false, plus: true };
  if (type === "number") {
    const whole = inputMode === "numeric" || (step !== undefined && step !== "" && step !== "any" && Number.isInteger(Number(step)));
    const negative = min === undefined || min === "" || Number(min) < 0;
    return { mode: "pad", decimal: !whole, minus: negative, plus: false };
  }
  if (inputMode === "numeric") return { mode: "pad", decimal: false, minus: false, plus: false };
  if (inputMode === "decimal") return { mode: "pad", decimal: true, minus: false, plus: false };
  const extras = type === "email" || inputMode === "email" ? "email" : type === "url" || inputMode === "url" ? "url" : "plain";
  const autoShift = type === "text" && extras === "plain" && autoCapitalize !== "off" && autoCapitalize !== "none";
  return { mode: "text", extras, multiline: false, autoShift };
}

/**
 * The text to put in a number input for what has been typed. A browser empties such an input when
 * handed a half-typed number, so "12." is shown on the keyboard and written as "12".
 */
export function numberValue(draft: string): string {
  const trimmed = draft.replace(/\.$/, "");
  return trimmed === "" || trimmed === "-" ? "" : trimmed;
}

/** Adds one key to a number being typed, ignoring what would stop it being a number. */
export function typeNumber(draft: string, key: string): string {
  if (key === "-") return draft.startsWith("-") ? draft.slice(1) : `-${draft}`;
  if (key === ".") return draft.includes(".") ? draft : `${draft === "" || draft === "-" ? `${draft}0` : draft}.`;
  return draft + key;
}

export const LETTER_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"].map((row) => [...row]);
export const DIGITS = [..."1234567890"];
export const SYMBOL_ROWS = [
  ["@", "#", "$", "%", "&", "*", "(", ")", "'", "\""],
  ["-", "+", "=", "/", "\\", ":", ";", "!", "?"],
  ["_", "<", ">", "[", "]", "{", "}"],
];
