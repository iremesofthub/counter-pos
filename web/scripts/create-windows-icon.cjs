/* eslint-disable @typescript-eslint/no-require-imports */
/* Makes every app icon from assets/logo-source.png: Windows, browser tab, and the logo on screen. */
const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("pngjs");
const pngToIco = require("png-to-ico");

const root = path.join(__dirname, "..");
const source = PNG.sync.read(fs.readFileSync(path.join(root, "assets", "logo-source.png")));
const { width, height, data } = source;

// The artwork carries stray specks inside its cut-out; drop any patch too small to be part of it.
const seen = new Uint8Array(width * height);
for (let start = 0; start < width * height; start += 1) {
  if (seen[start] || data[start * 4 + 3] === 0) continue;
  const patch = [start];
  seen[start] = 1;
  for (let i = 0; i < patch.length; i += 1) {
    const at = patch[i];
    const x = at % width;
    for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
      if (next < 0 || next >= width * height || seen[next] || data[next * 4 + 3] === 0) continue;
      seen[next] = 1;
      patch.push(next);
    }
  }
  if (patch.length < 400) for (const at of patch) data[at * 4 + 3] = 0;
}

// The square around the drawing, without the empty margin.
let left = width, top = height, right = 0, bottom = 0;
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    if (data[(y * width + x) * 4 + 3] < 8) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
}
const side = Math.round(Math.max(right - left, bottom - top) * 1.04);
const originX = Math.round((left + right - side) / 2);
const originY = Math.round((top + bottom - side) / 2);

/** Shrinks the square to `size`, averaging the pixels under each new one. */
function sized(size) {
  const image = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      for (let sy = originY + Math.floor((y * side) / size); sy < originY + Math.floor(((y + 1) * side) / size); sy += 1) {
        for (let sx = originX + Math.floor((x * side) / size); sx < originX + Math.floor(((x + 1) * side) / size); sx += 1) {
          count += 1;
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
          const at = (sy * width + sx) * 4;
          const alpha = data[at + 3];
          r += data[at] * alpha; g += data[at + 1] * alpha; b += data[at + 2] * alpha; a += alpha;
        }
      }
      const to = (y * size + x) * 4;
      if (a) image.data.set([Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round(a / count)], to);
    }
  }
  return PNG.sync.write(image);
}

fs.writeFileSync(path.join(root, "public", "logo.png"), sized(512));
const square = path.join(root, "assets", "culina.png");
fs.writeFileSync(square, sized(256));
pngToIco(square).then((ico) => {
  fs.writeFileSync(path.join(root, "assets", "culina.ico"), ico);
  fs.writeFileSync(path.join(root, "src", "app", "favicon.ico"), ico);
});
