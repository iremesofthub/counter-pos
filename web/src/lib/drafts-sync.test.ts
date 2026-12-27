import { describe, expect, it } from "vitest";
import type { Draft } from "./drafts";
import { draftToRow, mergeDrafts, rowToDraft } from "./drafts-sync";

const draft = (id: string, at: number, synced?: boolean): Draft => ({
  id, at, synced, type: "dine-in", table: "4", note: "no sugar", discount: 0,
  lines: [{ productId: "p", name: "Tea", unitPrice: 1000, qty: 2, choices: [] }],
});

describe("sharing drafts between devices", () => {
  it("survives the trip to the server", () => {
    const d = { ...draft("a", 1_797_700_000_000, true), by: "Aline" };
    expect(rowToDraft(draftToRow("b", d))).toEqual(d);
  });

  it("takes drafts saved elsewhere and drops ones opened elsewhere", () => {
    expect(mergeDrafts([draft("new", 2, true)], [draft("opened", 1, true)], []).map((d) => d.id)).toEqual(["new"]);
  });

  it("keeps a draft still waiting to upload", () => {
    expect(mergeDrafts([draft("s", 2, true)], [draft("offline", 1)], []).map((d) => d.id)).toEqual(["offline", "s"]);
  });

  it("does not bring back one removed here", () => {
    expect(mergeDrafts([draft("a", 1, true)], [], ["a"])).toEqual([]);
  });
});
