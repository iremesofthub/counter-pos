import { describe, expect, it } from "vitest";
import { trimBounds } from "./image-bounds";

/** A w x h white RGBA image; `ink` pixels are painted dark. */
function image(w: number, h: number, ink: Array<[number, number]> = []): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y] of ink) {
    const i = (y * w + x) * 4;
    px[i] = 20; px[i + 1] = 10; px[i + 2] = 5; px[i + 3] = 255;
  }
  return px;
}

describe("trimBounds", () => {
  it("finds the box around the visible pixels and ignores the white margin", () => {
    expect(trimBounds(image(6, 5, [[2, 1], [3, 1], [2, 3], [3, 3]]), 6, 5)).toEqual({ x: 2, y: 1, w: 2, h: 3 });
  });

  it("returns null for a blank image so callers can keep the original", () => {
    expect(trimBounds(image(4, 4), 4, 4)).toBeNull();
  });

  it("treats see-through pixels as empty and keeps soft edges", () => {
    const px = new Uint8ClampedArray(4 * 2 * 4);
    const i = (1 * 4 + 1) * 4;
    px[i] = 30; px[i + 1] = 20; px[i + 2] = 10; px[i + 3] = 255;
    const j = (1 * 4 + 2) * 4;
    px[j] = 20; px[j + 1] = 20; px[j + 2] = 20; px[j + 3] = 128;
    expect(trimBounds(px, 4, 2)).toEqual({ x: 1, y: 1, w: 2, h: 1 });
  });
});
