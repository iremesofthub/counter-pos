import { trimBounds } from "./image-bounds";

const MAX_SIDE = 400;

function canvasOf(source: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Crops the empty margin around a wordmark so it can print large on a narrow receipt. */
function cropToInk(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const { width: w, height: h } = canvas;
  const ink = trimBounds(ctx.getImageData(0, 0, w, h).data, w, h);
  if (!ink) return canvas;
  const pad = Math.round(Math.max(ink.w, ink.h) * 0.03);
  const sx = Math.max(0, ink.x - pad);
  const sy = Math.max(0, ink.y - pad);
  const sw = Math.min(w - sx, ink.w + pad * 2);
  const sh = Math.min(h - sy, ink.h + pad * 2);
  if (sx === 0 && sy === 0 && sw === w && sh === h) return canvas;
  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const octx = out.getContext("2d");
  if (!octx) return canvas;
  // White paper rather than transparency, so the logo keeps its contrast everywhere.
  octx.fillStyle = "#fff";
  octx.fillRect(0, 0, sw, sh);
  octx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

/**
 * Shrinks a picked picture to a small data URL. It is stored on the product
 * itself, so it works offline and syncs with the rest of the row.
 */
export async function toPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    return canvasOf(bitmap, bitmap.width, bitmap.height).toDataURL("image/webp", 0.8);
  } finally {
    bitmap.close();
  }
}

/** Business logo: a photo that is also cropped to the wordmark, without its empty sides. */
export async function toLogo(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    return cropToInk(canvasOf(bitmap, bitmap.width, bitmap.height)).toDataURL("image/webp", 0.85);
  } finally {
    bitmap.close();
  }
}

/** Trims white space from a logo saved before uploads were cropped. */
export async function trimLogoDataUrl(dataUrl: string): Promise<string> {
  if (!dataUrl) return dataUrl;
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const scaled = canvasOf(img, img.naturalWidth, img.naturalHeight);
  const cropped = cropToInk(scaled);
  return cropped === scaled ? dataUrl : cropped.toDataURL("image/webp", 0.85);
}
