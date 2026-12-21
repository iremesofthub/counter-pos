import { describe, expect, it } from "vitest";
import { newId } from "./api";

describe("newId", () => {
  it("is a version 4 uuid without randomUUID", () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(newId());
  });
});
