const SHIFTED: Record<string, string> = {
  "`": "~", "1": "!", "2": "@", "3": "#", "4": "$", "5": "%", "6": "^", "7": "&", "8": "*", "9": "(", "0": ")", "-": "_", "=": "+",
  "[": "{", "]": "}", "\\": "|", ";": ":", "'": "\"", ",": "<", ".": ">", "/": "?",
};

/** The character a key types, following the Shift key on the reference layout. */
export function keyText(key: string, shifted: boolean): string {
  if (/^[a-z]$/.test(key)) return shifted ? key.toUpperCase() : key;
  return shifted ? (SHIFTED[key] ?? key) : key;
}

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
