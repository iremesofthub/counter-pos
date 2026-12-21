import { describe, expect, it } from "vitest";
import { areas, clamp, places } from "./floor";

const table = (id: string, area = "", pos_x: number | null = null, pos_y: number | null = null) => ({ id, name: id, area, pos_x, pos_y });

describe("floor map", () => {
  it("keeps saved places and lines up the rest without overlap", () => {
    const at = places([table("a", "", 50, 60), ...["b", "c", "d", "e", "f", "g"].map((id) => table(id))]);
    expect(at.get("a")).toEqual({ x: 50, y: 60 });
    expect(at.get("b")).toEqual({ x: 30, y: 14 });
    expect(at.get("g")).toEqual({ x: 30, y: 38 });
    expect(new Set([...at.values()].map((p) => `${p.x},${p.y}`)).size).toBe(7);
  });

  it("stays inside the room and names each area once", () => {
    expect([clamp(-20), clamp(50.4), clamp(130)]).toEqual([8, 50, 92]);
    expect(areas([table("a", "Terrace"), table("b"), table("c", "Terrace")])).toEqual(["", "Terrace"]);
  });
});
