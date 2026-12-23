import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const server = await createServer({
  root: process.cwd(),
  logLevel: "error",
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  server: { middlewareMode: true },
  appType: "custom",
});

try {
  const { Receipt } = await server.ssrLoadModule("/src/components/Receipt.tsx");
  const order = {
    id: "preview", receiptNo: "A1B2-000001", orderNo: 1, type: "dine-in", table: "05",
    lines: [
      { productId: "1", name: "Ben & Jerry's Ice Cream", unitPrice: 499, qty: 1, choices: [] },
      { productId: "2", name: "Magnum Ice Cream Bars", unitPrice: 449, qty: 1, choices: [] },
      { productId: "3", name: "Talenti Gelato", unitPrice: 499, qty: 1, choices: [] },
      { productId: "4", name: "Yasso Frozen Yogurt", unitPrice: 399, qty: 1, choices: [] },
      { productId: "5", name: "Hott's Applesauce", unitPrice: 549, qty: 1, choices: [] },
      { productId: "6", name: "Fruit Roll-Ups", unitPrice: 348, qty: 1, choices: [] },
    ],
    total: 2743, tax: 0, method: "card", tendered: 2743,
    cashier: "Alex", receivedBy: "Jane Doe", card: { last4: "4821", auth: "739201", ref: "458912" },
    status: "paid", prepStatus: "served", createdAt: Date.now(), printCount: 0,
  };
  const settings = {
    name: "Retreat Café", branch: "", phone: "(830) 955-0187",
    address: "4720 Willow Creek Blvd\nRiverton, TX 78662", wifiOn: false, wifiName: "", wifiPassword: "", logo: "",
  };
  const markup = renderToStaticMarkup(React.createElement(Receipt, { order, settings, template: "cafe" }));
  const css = await readFile("src/app/globals.css", "utf8");
  const cafeCss = css.slice(css.indexOf("/* Café receipt:"), css.indexOf("#print-root"));
  const printCss = css.slice(css.indexOf("@media print"));
  const html = (body, extra = "") => `<!doctype html><html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; }
body { margin: 0; background: #d9d5cf; padding: 16px; }
${cafeCss}
${extra}
</style></head><body>${body}</body></html>`;
  await writeFile("D:/temp/tmp/opencode/cafe-current.html", html(`<div class="paper">${markup}</div>`, ".paper { width: 302px; margin: 0 auto; background: #fff; box-shadow: 0 2px 12px #0003; }\n.cafe-receipt { max-width: none; }"));
  await writeFile("D:/temp/tmp/opencode/cafe-print.html", html(`<div id="print-root">${markup}</div>`, `.paper { width: 302px; }\n${printCss}\n#print-root { display: block !important; width: 72mm; margin: 0 auto; background: #fff; }\nbody { background: #d9d5cf; }\nbody > #print-root { display: block !important; }`));
  console.log("wrote preview html");
} finally {
  await server.close();
}
