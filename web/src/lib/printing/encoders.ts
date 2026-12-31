import type { ImageOp, Op } from "./ops";

/** One bit per dot, eight dots to a byte, black = 1, as ESC/POS raster images want. */
export function packBits(img: ImageOp): Uint8Array {
  const rowBytes = img.w / 8;
  const out = new Uint8Array(rowBytes * img.h);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.px[y * img.w + x]) out[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
  return out;
}

/** The picture as 32-bit colour, which is how Epson ePOS and Star WebPRNT take a bitmap. */
function rgbaBase64(img: ImageOp): string {
  const rgba = new Uint8Array(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    const v = img.px[i] ? 0 : 255;
    rgba.set([v, v, v, 255], i * 4);
  }
  let bin = "";
  for (let i = 0; i < rgba.length; i += 0x8000) bin += String.fromCharCode(...rgba.subarray(i, i + 0x8000));
  return btoa(bin);
}

const ESC = 0x1b;
const GS = 0x1d;
const ALIGN = { left: 0, center: 1, right: 2 };
/** Dots across one letter of the printer's normal font. */
const DOTS_PER_COLUMN = 12;

/**
 * The picture with white at both sides, as wide as the line. Many printers print pictures from
 * the left edge whatever the alignment says, so the centring is part of the picture.
 */
function centred(img: ImageOp, dots: number): ImageOp {
  const w = Math.floor(dots / 8) * 8;
  if (img.w >= w) return img;
  const left = Math.floor((w - img.w) / 2);
  const px = new Uint8Array(w * img.h);
  for (let y = 0; y < img.h; y++) px.set(img.px.subarray(y * img.w, (y + 1) * img.w), y * w + left);
  return { t: "image", w, h: img.h, px };
}

/** ESC/POS bytes: what most receipt printers (Epson, Star in ESC/POS mode, Xprinter, Sunmi…) understand. */
export function escpos(ops: Op[], columns?: number): Uint8Array {
  const out: number[] = [ESC, 0x40, ESC, 0x47, 0x01]; // reset, then print each line twice over so it is darker
  const width = columns ? columns * DOTS_PER_COLUMN : 0;
  // Centre over the paper's own width: a wide printer holding narrow paper would otherwise centre off the page.
  if (width) out.push(GS, 0x4c, 0x00, 0x00, GS, 0x57, width & 255, width >> 8);
  let align = 0;
  let small = false;
  for (const op of ops) {
    if (op.t === "text") {
      const want = ALIGN[op.align ?? "left"];
      if (want !== align) out.push(ESC, 0x61, (align = want));
      if (!!op.small !== small) out.push(ESC, 0x4d, (small = !!op.small) ? 1 : 0);
      out.push(ESC, 0x45, op.bold ? 1 : 0, GS, 0x21, op.big ? 0x11 : 0);
      for (const ch of op.s) out.push(ch.charCodeAt(0) & 0x7f);
      out.push(0x0a);
    } else if (op.t === "image") {
      if (align !== 1) out.push(ESC, 0x61, (align = 1));
      const img = width ? centred(op, width) : op;
      const rb = img.w / 8;
      out.push(GS, 0x76, 0x30, 0x00, rb & 255, rb >> 8, img.h & 255, img.h >> 8);
      for (const b of packBits(img)) out.push(b);
    } else if (op.t === "feed") out.push(ESC, 0x64, Math.min(op.n, 255));
    else if (op.t === "cut") out.push(GS, 0x56, 0x42, 0x03); // feed a little, then cut
    else out.push(ESC, 0x70, 0x00, 0x19, 0xfa); // open the cash drawer on pin 2
  }
  return Uint8Array.from(out);
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The body of an Epson ePOS-Print request. */
export function eposXml(ops: Op[]): string {
  const parts: string[] = [];
  for (const op of ops) {
    if (op.t === "text") {
      if (op.small) parts.push(`<text font="font_b"/>`);
      parts.push(
        `<text align="${op.align ?? "left"}"/><text em="${!!op.bold}"/><text width="${op.big ? 2 : 1}" height="${op.big ? 2 : 1}"/><text>${xml(op.s)}&#10;</text>`,
      );
      if (op.small) parts.push(`<text font="font_a"/>`);
    } else if (op.t === "image") {
      parts.push(`<text align="center"/><image width="${op.w}" height="${op.h}" color="color_1" mode="mono">${rgbaBase64(op)}</image>`);
    } else if (op.t === "feed") parts.push(`<feed line="${op.n}"/>`);
    else if (op.t === "cut") parts.push(`<cut type="feed"/>`);
    else parts.push(`<pulse drawer="drawer_1" time="pulse_100"/>`);
  }
  return (
    `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body>` +
    `<epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print"><text lang="en"/>${parts.join("")}</epos-print></s:Body></s:Envelope>`
  );
}

/** The body of a Star WebPRNT request. */
export function starXml(ops: Op[]): string {
  const parts: string[] = [];
  for (const op of ops) {
    if (op.t === "text") {
      const size = op.big ? ` width="2" height="2"` : "";
      parts.push(`<alignment position="${op.align ?? "left"}"/><text emphasis="${!!op.bold}"${size}${op.small ? ` font="font_b"` : ""}>${xml(op.s)}\n</text>`);
    } else if (op.t === "image") {
      parts.push(`<alignment position="center"/><bitmap width="${op.w}" height="${op.h}">${rgbaBase64(op)}</bitmap>`);
    } else if (op.t === "feed") parts.push(`<feed line="${op.n}"/>`);
    else if (op.t === "cut") parts.push(`<cutpaper feed="true" type="partial"/>`);
    else parts.push(`<peripheral channel="1" on="200" off="200"/>`);
  }
  return `<root checkedblock="true">${parts.join("")}</root>`;
}
