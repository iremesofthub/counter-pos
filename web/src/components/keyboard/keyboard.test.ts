import { describe, expect, it } from "vitest";
import { backspaceAt, insertAt, keyboardFor, numberValue, typeNumber } from "./keyboard";

const field = (type: string, inputMode = "", extra: { step?: string; min?: string } = {}) =>
  keyboardFor({ tag: "INPUT", type, inputMode, ...extra });

describe("insertAt and backspaceAt", () => {
  it("inserts at the caret and over a selection", () => {
    expect(insertAt("abc", 1, 1, "X")).toEqual({ value: "aXbc", caret: 2 });
    expect(insertAt("hello", 1, 4, "i")).toEqual({ value: "hio", caret: 2 });
  });
  it("deletes a selection, one character, or a whole emoji", () => {
    expect(backspaceAt("hello", 1, 4)).toEqual({ value: "ho", caret: 1 });
    expect(backspaceAt("abc", 2, 2)).toEqual({ value: "ac", caret: 1 });
    expect(backspaceAt("😀a", 2, 2)).toEqual({ value: "a", caret: 0 });
    expect(backspaceAt("abc", 0, 0)).toEqual({ value: "abc", caret: 0 });
  });
});

describe("keyboardFor", () => {
  it("gives a number pad to numbers, PINs and phones", () => {
    expect(field("number", "numeric", { min: "0" })).toEqual({ mode: "pad", decimal: false, minus: false, plus: false });
    expect(field("number", "", { step: "any" })).toEqual({ mode: "pad", decimal: true, minus: true, plus: false });
    expect(field("password", "numeric")).toEqual({ mode: "pad", decimal: false, minus: false, plus: false });
    expect(field("tel", "tel")).toEqual({ mode: "pad", decimal: false, minus: false, plus: true });
  });
  it("gives letters to text, without a capital for emails and passwords", () => {
    expect(field("text")).toMatchObject({ mode: "text", autoShift: true });
    expect(field("email")).toMatchObject({ extras: "email", autoShift: false });
    expect(field("password")).toMatchObject({ autoShift: false });
    expect(keyboardFor({ tag: "TEXTAREA", type: "textarea", inputMode: "" })).toMatchObject({ multiline: true });
  });
  it("ignores fields that are not typed into", () => {
    for (const type of ["checkbox", "radio", "file", "date", "range", "hidden", "submit"]) expect(field(type)).toBeNull();
    expect(keyboardFor({ tag: "SELECT", type: "select-one", inputMode: "" })).toBeNull();
  });
});

describe("number typing", () => {
  it("builds a decimal without losing the point", () => {
    expect(typeNumber("12", ".")).toBe("12.");
    expect(numberValue("12.")).toBe("12");
    expect(typeNumber("12.", "5")).toBe("12.5");
    expect(typeNumber("12.5", ".")).toBe("12.5");
    expect(typeNumber("", ".")).toBe("0.");
  });
  it("toggles the minus sign", () => {
    expect(typeNumber("5", "-")).toBe("-5");
    expect(typeNumber("-5", "-")).toBe("5");
    expect(numberValue("-")).toBe("");
  });
});
