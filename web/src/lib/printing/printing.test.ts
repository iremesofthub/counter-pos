import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../settings";
import type { Order } from "../types";
import { cleanAddress } from "./config";
import { eposXml, escpos, packBits, starXml } from "./encoders";
import { qrImage, toMono, wifiText } from "./images";
import { kitchenOps, plain, receiptOps, receiptQrText, row, testOps, widthOps, wrap, type Op } from "./ops";
import { sendNetwork } from "./transports";

const ORDER: Order = {
  id: "x", receiptNo: "A1-000001", orderNo: 7, type: "dine-in", table: "5",
  lines: [{ productId: "p", name: "Café & <Crème> with a very long name that will not fit", unitPrice: 1500, qty: 2, choices: ["Whole", "Extra shot"] }],
  total: 3000, method: "cash", tendered: 5000, cashier: "Aline", status: "paid", prepStatus: "served",
  createdAt: Date.UTC(2026, 11, 20, 10, 0), printCount: 0,
};
const OPTS = { columns: 42, cut: true, drawer: true };

describe("receipt text", () => {
  it("turns accents and symbols into plain letters", () => {
    expect(plain("Café “Crème” – ok")).toBe('Cafe "Creme" - ok');
    expect(plain("日本")).toBe("??");
  });
  it("puts left and right text on one line of exactly the width", () => {
    expect(row("Total", "3,000", 20)).toHaveLength(20);
    expect(row("A very long product name indeed", "3,000", 20)).toHaveLength(20);
    expect(row("A very long product name indeed", "3,000", 20).endsWith(" 3,000")).toBe(true);
  });
  it("wraps words and splits one that is too long", () => {
    expect(wrap("one two three four", 9)).toEqual(["one two", "three", "four"]);
    expect(wrap("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });
  it("never makes a line wider than the paper", () => {
    for (const columns of [42, 32]) {
      const texts = receiptOps(ORDER, DEFAULT_SETTINGS, { ...OPTS, columns }).filter((o): o is Extract<Op, { t: "text" }> => o.t === "text");
      for (const t of texts) expect(t.s.length).toBeLessThanOrEqual(columns);
    }
  });
  it("prints no VAT line on the customer receipt", () => {
    const text = receiptOps(ORDER, DEFAULT_SETTINGS, OPTS)
      .filter((o): o is Extract<Op, { t: "text" }> => o.t === "text")
      .map((o) => o.s)
      .join("\n");
    expect(text).not.toMatch(/VAT/i);
  });
  it("marks copies and unpaid orders, opens the drawer only for paid cash, and cuts last", () => {
    const text = (ops: Op[]) => ops.filter((o) => o.t === "text").map((o) => (o as { s: string }).s).join("\n");
    expect(text(receiptOps({ ...ORDER, printCount: 1 }, DEFAULT_SETTINGS, OPTS))).toContain("** COPY **");
    expect(text(receiptOps({ ...ORDER, status: "open" }, DEFAULT_SETTINGS, OPTS))).toContain("NOT PAID");
    expect(receiptOps(ORDER, DEFAULT_SETTINGS, OPTS).some((o) => o.t === "drawer")).toBe(true);
    expect(receiptOps({ ...ORDER, method: "card" }, DEFAULT_SETTINGS, OPTS).some((o) => o.t === "drawer")).toBe(false);
    expect(receiptOps({ ...ORDER, status: "open" }, DEFAULT_SETTINGS, OPTS).some((o) => o.t === "drawer")).toBe(false);
    expect(receiptOps(ORDER, DEFAULT_SETTINGS, OPTS).at(-1)).toEqual({ t: "cut" });
    expect(receiptOps(ORDER, DEFAULT_SETTINGS, { ...OPTS, cut: false, drawer: false }).some((o) => o.t === "cut" || o.t === "drawer")).toBe(false);
  });
});

describe("cafe receipt", () => {
  const SETTINGS = {
    ...DEFAULT_SETTINGS, name: "Retreat Café", branch: "",
    address: "4720 Willow Creek Blvd\nRiverton, TX 78662", phone: "(830) 955-0187",
  };
  const CARD_ORDER: Order = {
    ...ORDER, cashier: "Alex", receivedBy: "Jane Doe", method: "card", tendered: 3000,
    card: { last4: "4821", auth: "739201", ref: "458912" },
  };
  const texts = (ops: Op[]) => ops.filter((o): o is Extract<Op, { t: "text" }> => o.t === "text");
  const text = (ops: Op[]) => texts(ops).map((o) => o.s).join("\n");
  const QR = { t: "image" as const, w: 8, h: 1, px: Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 1]) };

  it("renders the sample layout from live order and settings", () => {
    const ops = receiptOps(CARD_ORDER, SETTINGS, { ...OPTS, template: "cafe", receiptQr: QR });
    const out = text(ops);
    expect(out).toContain("Retreat Cafe");
    expect(out).toContain("4720 Willow Creek Blvd");
    expect(out).toContain("Riverton, TX 78662");
    expect(out).toContain("(830) 955-0187");
    expect(out).toContain("Printed by: ALEX");
    expect(out).not.toContain("JANE DOE");
    expect(out).toMatch(/^ITEM\s+QTY\s+PRICE\s+TOTAL$/m);
    expect(out).toMatch(/\s2 1,500 3,000$/m);
    expect(out).toContain("SUBTOTAL");
    expect(out).toContain("RWF 3,000");
    expect(out).toContain("DEBIT CARD");
    expect(out).toContain("Card #:    **** **** **** 4821");
    expect(out).toContain("Auth #:    739201");
    expect(out).toContain("Ref #:     458912");
    expect(out).toContain("Thank you for your contribution");
    expect(out).not.toMatch(/VAT/i);
    expect(ops.filter((o) => o.t === "image")).toEqual([QR]);
    expect(ops.at(-1)).toEqual({ t: "cut" });
  });

  it("prints the logo as the header, and the business name when there is no logo", () => {
    const LOGO = { ...QR, px: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0]) };
    const withLogo = receiptOps(CARD_ORDER, SETTINGS, { ...OPTS, template: "cafe", logo: LOGO });
    expect(withLogo[0]).toEqual(LOGO);
    expect(text(withLogo)).not.toContain("Retreat Cafe");

    const withoutLogo = receiptOps(CARD_ORDER, SETTINGS, { ...OPTS, template: "cafe" });
    expect(withoutLogo[0]).toEqual({ t: "text", s: "Retreat Cafe", bold: true, big: true, align: "center" });
    expect(text(withoutLogo)).toContain("Retreat Cafe");
  });

  it("shows card details only when the order was paid by card", () => {
    const cash: Order = { ...CARD_ORDER, method: "cash", tendered: 5000 };
    const out = text(receiptOps(cash, SETTINGS, { ...OPTS, template: "cafe" }));
    expect(out).toContain("CASH");
    expect(out).toContain("Change");
    expect(out).not.toMatch(/Card #|Auth #|Ref #|DEBIT CARD/);
  });

  it("keeps cafe text and double-size totals inside 80 mm and 58 mm paper", () => {
    const longOrder: Order = {
      ...CARD_ORDER,
      lines: [{ ...ORDER.lines[0], name: "A very long product name that has to wrap onto several lines", unitPrice: 1_234_567, qty: 3 }],
      total: 3_703_701,
    };
    for (const columns of [42, 32]) {
      const all = texts(receiptOps(longOrder, SETTINGS, { ...OPTS, columns, template: "cafe" }));
      for (const t of all) expect(t.s.length).toBeLessThanOrEqual(columns);
      for (const t of all.filter((x) => x.big)) expect(t.s.length).toBeLessThanOrEqual(columns / 2);
    }
  });

  it("builds a QR summary from the receipt", () => {
    const qr = receiptQrText(CARD_ORDER, SETTINGS);
    expect(qr).toContain("Receipt A1-000001");
    expect(qr).toContain("Order #7");
    expect(qr).toContain("RWF 3,000");
  });
});

describe("proforma invoice receipt", () => {
  const settings = {
    ...DEFAULT_SETTINGS, name: "TEST Cafe", address: "KAYONZA- EASTERN PROVINCE", addressLine2: "MUKARANGE/KAYONZA",
    tin: "149575797", momoCode: "0543080", momoName: "C A BASHANA GENERAL EN", ebmPhone: "0788000000",
  };
  const order: Order = {
    ...ORDER, table: "22", total: 6000, method: "cash", tendered: 0, cashier: "Isimbi", status: "open",
    lines: [
      { productId: "a", name: "Cafe Latte Medium", unitPrice: 4000, qty: 1, choices: [] },
      { productId: "b", name: "Butter Croisant", unitPrice: 2000, qty: 1, choices: [] },
    ],
    createdAt: new Date(2026, 11, 27, 13, 5).getTime(),
  };
  const texts = (o: Order, s = settings, columns = 42) =>
    receiptOps(o, s, { columns, cut: false, drawer: false, template: "proforma" }).filter((op): op is Extract<Op, { t: "text" }> => op.t === "text");

  it("prints the same lines as the paper original", () => {
    expect(texts(order).map((t) => t.s).slice(1)).toEqual([
      "KAYONZA- EASTERN PROVINCE", "MUKARANGE/KAYONZA", "PHONE: ", "TIN:149575797",
      "MOMO PAY: 0543080 C A BASHANA GENERAL EN", "", "*****", "PROFORMA INVOICE", "",
      "-".repeat(41), "Item                 Qty          Total", "-".repeat(41),
      "CAFE LATTE MEDIUM", "                      1             4000",
      "BUTTER CROISANT", "                      1             2000",
      "-".repeat(41), "                      TOTAL         6000", "", "-".repeat(41), "",
      "Table 22", "Served by:ISIMBI", "", "", "*** Thanks ***", "",
      "12/27/2026                  13:05", "NB:if EBM is not working,contact:  0788000000",
    ]);
    expect(texts(order).find((t) => t.s.startsWith("MOMO PAY"))?.bold).toBe(true);
  });

  it("leaves out empty details and shows a discount", () => {
    const out = texts({ ...order, table: undefined, total: 5500, discount: 500 }, { ...settings, tin: "", momoCode: "", ebmPhone: "" }).map((t) => t.s).join("\n");
    expect(out).not.toMatch(/TIN|MOMO|EBM|Table/);
    expect(out).toContain("SUBTOTAL");
    expect(out).toContain("-500");
  });

  it("fits 58 mm paper", () => {
    for (const t of texts(order, settings, 32)) expect(t.s.length).toBeLessThanOrEqual(t.small ? 42 : 32);
  });
});

describe("kitchen ticket", () => {
  const texts = (ops: Op[]) => ops.filter((o): o is Extract<Op, { t: "text" }> => o.t === "text");
  it("shows where, what and the note, with no prices", () => {
    const ops = kitchenOps({ ...ORDER, note: "no sugar" }, ORDER.lines, { columns: 42, cut: true });
    const all = texts(ops).map((t) => t.s).join("\n");
    expect(all).toContain("Table 5");
    expect(all).toContain("Order #7");
    expect(all).toContain("NOTE: no sugar");
    expect(all).toContain("Whole, Extra shot");
    expect(all).not.toMatch(/1,?500|3,?000|TOTAL|VAT/);
    expect(ops.at(-1)).toEqual({ t: "cut" });
  });
  it("keeps double-size lines inside the paper, which takes two columns per letter", () => {
    for (const columns of [42, 32]) {
      for (const t of texts(kitchenOps(ORDER, ORDER.lines, { columns, cut: false })).filter((x) => x.big)) expect(t.s.length).toBeLessThanOrEqual(columns / 2);
    }
  });
  it("has no cut when switched off", () => {
    expect(kitchenOps(ORDER, ORDER.lines, { columns: 42, cut: false }).some((o) => o.t === "cut")).toBe(false);
  });
});

describe("printer languages", () => {
  const ops: Op[] = [
    { t: "text", s: "Hi", bold: true, big: true, align: "center" },
    { t: "feed", n: 2 }, { t: "drawer" }, { t: "cut" },
  ];
  it("writes ESC/POS commands", () => {
    expect([...escpos(ops)]).toEqual([
      0x1b, 0x40, 0x1b, 0x47, 1, // reset, darker print
      0x1b, 0x61, 1, 0x1b, 0x45, 1, 0x1d, 0x21, 0x11, 0x48, 0x69, 0x0a, // centered, bold, double size, "Hi", new line
      0x1b, 0x64, 2, // feed
      0x1b, 0x70, 0, 0x19, 0xfa, // drawer
      0x1d, 0x56, 0x42, 3, // cut
    ]);
  });
  it("writes an Epson ePOS-Print request with the text escaped", () => {
    const body = eposXml([{ t: "text", s: "A & <B>" }, { t: "cut" }]);
    expect(body).toContain("<epos-print xmlns=\"http://www.epson-pos.com/schemas/2011/03/epos-print\">");
    expect(body).toContain("A &amp; &lt;B&gt;&#10;</text>");
    expect(body).toContain('<cut type="feed"/>');
    expect(eposXml(ops)).toContain('<pulse drawer="drawer_1" time="pulse_100"/>');
  });
  it("writes a Star WebPRNT request with the text escaped", () => {
    const body = starXml([{ t: "text", s: "A & <B>", bold: true }, { t: "cut" }, { t: "drawer" }]);
    expect(body.startsWith('<root checkedblock="true">')).toBe(true);
    expect(body).toContain('<text emphasis="true">A &amp; &lt;B&gt;\n</text>');
    expect(body).toContain('<cutpaper feed="true" type="partial"/>');
    expect(body).toContain('<peripheral channel="1" on="200" off="200"/>');
  });
  it("tells the printer how wide the paper is", () => {
    expect([...escpos([], 32)].slice(5)).toEqual([0x1d, 0x4c, 0, 0, 0x1d, 0x57, 0x80, 0x01]); // 384 dots, 58 mm
    expect([...escpos([], 42)].slice(9)).toEqual([0x1d, 0x57, 0xf8, 0x01]); // 504 dots, 80 mm
  });
  it("centres a picture itself, for printers that print pictures from the left", () => {
    const b = escpos([{ t: "image", w: 8, h: 1, px: new Uint8Array(8).fill(1) }], 32);
    const at = b.findIndex((v, i) => v === 0x1d && b[i + 1] === 0x76);
    const row = [...b.slice(at + 8, at + 8 + 48)];
    // 8 black dots in the middle of 384: dots 188 to 195.
    expect([b[at + 4], ...row.slice(23, 25), row.filter(Boolean).length]).toEqual([48, 0x0f, 0xf0, 2]);
  });
  it("keeps a whole item name, its price and a long business name on narrow paper", () => {
    const ops = receiptOps(ORDER, { ...DEFAULT_SETTINGS, name: "The Very Long Business Name Cafe" }, { ...OPTS, columns: 32 });
    const lines = ops.filter((o): o is Extract<Op, { t: "text" }> => o.t === "text");
    for (const t of lines) expect(t.s.length).toBeLessThanOrEqual(t.big ? 16 : 32);
    const words = lines.map((t) => t.s.trim()).join(" ").replace(/ +/g, " ");
    expect(words).toContain("2 x Cafe & <Creme> with a 3,000 very long name that will not fit");
  });
  it("makes a width check with one line for each paper, both ending in END", () => {
    const lines = widthOps().filter((o): o is Extract<Op, { t: "text" }> => o.t === "text").slice(1).map((o) => o.s);
    expect(lines.map((s) => [s.length, s.slice(0, 5), s.slice(-3)])).toEqual([[32, "58 mm", "END"], [42, "80 mm", "END"]]);
  });
  it("makes a test page", () => {
    expect(testOps("Shop", { columns: 32, cut: true, drawer: false }).at(-1)).toEqual({ t: "cut" });
  });
});

describe("network printer", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });

  it("sends ESC/POS bytes to the network API and resolves on success", async () => {
    const captured: { url: string; body: string }[] = [];
    globalThis.fetch = ((url: string, init: RequestInit) => {
      captured.push({ url: String(url), body: String(init.body) });
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    }) as typeof fetch;

    await sendNetwork("192.168.1.50:9100", new Uint8Array([0x1b, 0x40, 0x48, 0x69, 0x0a]));
    expect(captured).toHaveLength(1);
    expect(captured[0].url).toBe("/api/print/network");
    const parsed = JSON.parse(captured[0].body);
    expect(parsed.address).toBe("192.168.1.50:9100");
    const bytes = Uint8Array.from(atob(parsed.bytes), (c) => c.charCodeAt(0));
    expect([...bytes]).toEqual([0x1b, 0x40, 0x48, 0x69, 0x0a]);
  });

  it("defaults to port 9100 on the server when no port is given", async () => {
    const captured: string[] = [];
    globalThis.fetch = ((url: string, init: RequestInit) => {
      captured.push(String(init.body));
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    }) as typeof fetch;

    await sendNetwork("printer.local", new Uint8Array([0x1b]));
    const parsed = JSON.parse(captured[0]);
    expect(parsed.address).toBe("printer.local");
  });

  it("throws when the address is invalid", async () => {
    await expect(sendNetwork("not an address!", new Uint8Array([0x1b]))).rejects.toThrow(/network address/);
  });

  it("throws when the server returns an error", async () => {
    globalThis.fetch = (() => Promise.resolve(new Response(JSON.stringify({ error: "printer unreachable" }), { status: 502 }))) as typeof fetch;
    await expect(sendNetwork("192.168.1.99:9100", new Uint8Array([0x1b]))).rejects.toThrow(/printer unreachable/);
  });
});

describe("printer address", () => {
  it("accepts an address with or without port and protocol", () => {
    expect(cleanAddress(" 192.168.1.50 ")).toBe("192.168.1.50");
    expect(cleanAddress("http://192.168.1.50:8008/")).toBe("192.168.1.50:8008");
    expect(cleanAddress("printer.local")).toBe("printer.local");
  });
  it("refuses anything that is not an address", () => {
    for (const bad of ["", "a b", "192.168.1.50/path?x=1", "javascript:alert(1)", "http://"]) expect(cleanAddress(bad)).toBeNull();
  });
});

describe("logo and Wi-Fi code", () => {
  const rgba = (px: number[][]) => Uint8ClampedArray.from(px.flatMap(([r, g, b, a]) => [r, g, b, a]));
  it("turns dark dots black and light or see-through dots white", () => {
    const img = toMono(rgba([[0, 0, 0, 255], [255, 255, 255, 255], [0, 0, 0, 0], [200, 30, 30, 255]]), 4, 1);
    expect([...img.px]).toEqual([1, 0, 0, 1]);
  });
  it("packs eight dots to a byte, black as 1", () => {
    expect([...packBits({ t: "image", w: 8, h: 1, px: Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 1]) })]).toEqual([0x81]);
  });
  it("makes a QR whose width is a multiple of 8 and which fits", () => {
    const q = qrImage("WIFI:T:WPA;S:Cafe;P:secret;;", 160);
    expect(q.w % 8).toBe(0);
    expect(q.w).toBeLessThanOrEqual(160 + 8);
    expect(q.px.some((v) => v === 1)).toBe(true);
  });
  it("escapes the Wi-Fi name and password", () => {
    expect(wifiText({ ...DEFAULT_SETTINGS, wifiName: "My;Cafe", wifiPassword: "a:b" })).toBe("WIFI:T:WPA;S:My\\;Cafe;P:a\\:b;;");
  });
  const img = { t: "image" as const, w: 8, h: 2, px: Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]) };
  it("sends the picture in every printer language", () => {
    const b = escpos([img]);
    expect([...b.slice(5, 8)]).toEqual([0x1b, 0x61, 1]); // reset, then centre
    const at = b.findIndex((v, i) => v === 0x1d && b[i + 1] === 0x76);
    expect([...b.slice(at, at + 8 + 2)]).toEqual([0x1d, 0x76, 0x30, 0, 1, 0, 2, 0, 0x80, 0x01]);
    expect(eposXml([img])).toMatch(/<image width="8" height="2" color="color_1" mode="mono">[A-Za-z0-9+/=]+<\/image>/);
    expect(starXml([img])).toMatch(/<bitmap width="8" height="2">[A-Za-z0-9+/=]+<\/bitmap>/);
  });
  it("puts the logo first and the Wi-Fi code under the Wi-Fi lines", () => {
    const ops = receiptOps(ORDER, { ...DEFAULT_SETTINGS, wifiOn: true, wifiName: "Cafe", wifiPassword: "x" }, { ...OPTS, logo: img, wifi: img });
    expect(ops[0].t).toBe("image");
    const i = ops.findIndex((o, k) => k > 0 && o.t === "image");
    expect(ops[i - 1]).toMatchObject({ t: "text", s: "Password: x" });
  });
});
