import { describe, expect, it } from "vitest";
import { byName, menuLink, nextNames, onlyThisComputer } from "./logic";

describe("tables", () => {
  it("builds the link a QR code carries", () => {
    expect(menuLink("http://192.168.1.5:3100/", "abc")).toBe("http://192.168.1.5:3100/m#t=abc");
  });

  it("spots an address a phone cannot open", () => {
    expect(onlyThisComputer("http://localhost:3000")).toBe(true);
    expect(onlyThisComputer("http://127.0.0.1:3000")).toBe(true);
    expect(onlyThisComputer("http://172.20.10.5:3100")).toBe(false);
  });

  it("numbers new tables without repeating", () => {
    expect(nextNames(["1", "3", "Terrace"], 3)).toEqual(["2", "4", "5"]);
  });

  it("sorts numbers as numbers", () => {
    expect([{ name: "10" }, { name: "2" }].sort(byName).map((t) => t.name)).toEqual(["2", "10"]);
  });
});
