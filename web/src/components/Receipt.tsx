"use client";

import QRCode from "qrcode";
import { useMemo } from "react";
import { BUSINESS } from "@/lib/brand";
import { money } from "@/lib/calc";
import { receiptQrText } from "@/lib/printing/ops";
import type { ReceiptTemplate } from "@/lib/receipt-templates";
import type { Settings } from "@/lib/settings";
import type { Order } from "@/lib/types";

const METHOD = { cash: "Cash", momo: "Mobile money", card: "Card" };
const CAFE_METHOD: Record<Order["method"], string> = { cash: "CASH", momo: "MOBILE MONEY", card: "DEBIT CARD" };
const cafePrice = (amount: number) => money(amount, "").trim();

function Row({ left, right, bold }: { left: string; right: string; bold?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: bold ? 700 : 400 }}>
      <span>{left}</span>
      <span style={{ whiteSpace: "nowrap" }}>{right}</span>
    </div>
  );
}

function ClassicReceipt({ order, settings }: { order: Order; settings: Settings }) {
  const rule = <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />;
  return (
    <div style={{ padding: "8px 4px" }}>
      <div style={{ textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, and printing needs a plain image */}
        {settings.logo && <img src={settings.logo} alt="" style={{ display: "block", margin: "0 auto 4px", maxWidth: "60%", maxHeight: 64 }} />}
        <strong>{settings.name}</strong>
        <div>{settings.branch}</div>
        {settings.address && <div>{settings.address}</div>}
        {settings.phone && <div>Tel: {settings.phone}</div>}
        {order.printCount > 0 && <div><strong>** COPY **</strong></div>}
        <div style={{ fontSize: 20, fontWeight: 700 }}>Order #{order.orderNo}</div>
        <div>{order.type}{order.table ? ` · table ${order.table}` : ""}</div>
      </div>
      {rule}
      <Row left="Receipt" right={order.receiptNo} />
      <Row left="Date" right={new Date(order.createdAt).toLocaleString("en-GB")} />
      <Row left="Served by" right={order.cashier} />
      {rule}
      {order.lines.map((line, i) => (
        <div key={i}>
          <Row left={`${line.qty} x ${line.name}`} right={money(line.unitPrice * line.qty, "")} />
          {line.choices.length > 0 && <div style={{ paddingLeft: 12 }}>{line.choices.join(", ")}</div>}
        </div>
      ))}
      {rule}
      {!!order.discount && (
        <>
          <Row left="Subtotal" right={money(order.total + order.discount, "")} />
          <Row left="Discount" right={`-${money(order.discount, "").trim()}`} />
        </>
      )}
      <Row left="TOTAL" right={money(order.total, BUSINESS.currency)} bold />
      {order.status === "open"
        ? <div style={{ fontWeight: 700 }}>NOT PAID</div>
        : <Row left={METHOD[order.method]} right={money(order.tendered, "")} />}
      {order.tendered > order.total && <Row left="Change" right={money(order.tendered - order.total, "")} />}
      {rule}
      {order.note && <div>Note: {order.note}</div>}
      {settings.wifiOn && (
        <div style={{ textAlign: "center" }}>
          <div>Wi-Fi: {settings.wifiName}</div>
          {settings.wifiPassword && <div>Password: {settings.wifiPassword}</div>}
        </div>
      )}
      <div style={{ textAlign: "center" }}>Thank you!</div>
    </div>
  );
}

/** Rendered synchronously so the QR is already there when window.print() runs. */
function ReceiptQr({ text }: { text: string }) {
  const code = useMemo(() => {
    try {
      const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
      return { size: qr.modules.size, modules: qr.modules };
    } catch {
      return null;
    }
  }, [text]);
  if (!code) return null;
  const quiet = 2;
  const side = code.size + quiet * 2;
  let path = "";
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) {
      if (code.modules.get(y, x)) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }
  }
  return (
    <svg className="cafe-qr" viewBox={`0 0 ${side} ${side}`} role="img" aria-label="Receipt QR code" shapeRendering="crispEdges">
      <rect width={side} height={side} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

function CafeReceipt({ order, settings }: { order: Order; settings: Settings }) {
  const address = settings.address.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const contact = [settings.branch.trim(), ...address, settings.phone.trim()].filter(Boolean);
  const subtotal = order.total + (order.discount ?? 0);
  const receivedBy = order.receivedBy?.trim() || order.cashier;
  const card = order.card;
  return (
    <div className="cafe-receipt">
      <header className="cafe-header">
        {settings.logo
          // eslint-disable-next-line @next/next/no-img-element -- a data URL, and printing needs a plain image
          ? <img className="cafe-logo" src={settings.logo} alt={settings.name} />
          : <div className="cafe-brand-script">{settings.name}</div>}
        {contact.length > 0 && (
          <div className="cafe-contact">
            {contact.map((line, i) => <div key={i}>{line}</div>)}
          </div>
        )}
        {order.printCount > 0 && <div className="cafe-copy">** COPY **</div>}
      </header>

      <div className="cafe-meta">
        <div>Cashier: {order.cashier}</div>
        <div>Received By: {receivedBy}</div>
      </div>
      <div className="cafe-rule" role="presentation" />

      <div className="cafe-table">
        <div className="cafe-table-head">
          <span>ITEM</span><span>QTY</span><span>PRICE</span><span>TOTAL</span>
        </div>
        {order.lines.map((line, i) => (
          <div className="cafe-item" key={i}>
            <div className="cafe-item-name">
              {line.name}
              {line.choices.length > 0 && <div className="cafe-item-choices">{line.choices.join(", ")}</div>}
            </div>
            <span className="num">{line.qty}</span>
            <span className="num">{cafePrice(line.unitPrice)}</span>
            <span className="num">{cafePrice(line.unitPrice * line.qty)}</span>
          </div>
        ))}
      </div>
      {order.note && <div className="cafe-note">Note: {order.note}</div>}
      <div className="cafe-rule" role="presentation" />

      <div className="cafe-summary">
        <div className="cafe-summary-row">
          <span className="cafe-summary-label">SUBTOTAL</span>
          <span className="cafe-summary-value">{cafePrice(subtotal)}</span>
        </div>
        {!!order.discount && (
          <div className="cafe-summary-row">
            <span className="cafe-summary-label">DISCOUNT</span>
            <span className="cafe-summary-value">-{cafePrice(order.discount)}</span>
          </div>
        )}
        <div className="cafe-summary-row cafe-total-row">
          <span className="cafe-summary-label">TOTAL</span>
          <span className="cafe-summary-value">{money(order.total, BUSINESS.currency)}</span>
        </div>
      </div>

      <div className="cafe-payment">
        {order.status === "open" ? (
          <div className="cafe-unpaid">NOT PAID</div>
        ) : (
          <>
            <div className="cafe-pay-head">
              <span>{CAFE_METHOD[order.method]}</span>
              <span>{cafePrice(order.method === "cash" ? order.tendered : order.total)}</span>
            </div>
            {order.method === "cash" && order.tendered > order.total && (
              <div className="cafe-pay-detail"><span>Change</span><span>{cafePrice(order.tendered - order.total)}</span></div>
            )}
            {order.method === "card" && card && (
              <div className="cafe-card-lines">
                {card.last4?.trim() && <div><span>Card #:</span><span>**** **** **** {card.last4.trim()}</span></div>}
                {card.auth?.trim() && <div><span>Auth #:</span><span>{card.auth.trim()}</span></div>}
                {card.ref?.trim() && <div><span>Ref #:</span><span>{card.ref.trim()}</span></div>}
              </div>
            )}
          </>
        )}
      </div>
      <div className="cafe-rule" role="presentation" />

      {settings.wifiOn && (
        <div className="cafe-wifi">
          <div>Wi-Fi: {settings.wifiName}</div>
          {settings.wifiPassword && <div>Password: {settings.wifiPassword}</div>}
        </div>
      )}
      <div className="cafe-thanks">Thank you for your contribution</div>
      <ReceiptQr text={receiptQrText(order, settings)} />
    </div>
  );
}

export function Receipt({ order, settings, template = "classic" }: { order: Order; settings: Settings; template?: ReceiptTemplate }) {
  return template === "cafe"
    ? <CafeReceipt order={order} settings={settings} />
    : <ClassicReceipt order={order} settings={settings} />;
}
