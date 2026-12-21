import { BUSINESS } from "@/lib/brand";
import { money } from "@/lib/calc";
import type { Settings } from "@/lib/settings";
import type { Order } from "@/lib/types";

const METHOD = { cash: "Cash", momo: "Mobile money", card: "Card" };

function Row({ left, right, bold }: { left: string; right: string; bold?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: bold ? 700 : 400 }}>
      <span>{left}</span>
      <span style={{ whiteSpace: "nowrap" }}>{right}</span>
    </div>
  );
}

export function Receipt({ order, settings }: { order: Order; settings: Settings }) {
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
      <Row left={`incl. VAT ${BUSINESS.vatRate * 100}%`} right={money(order.tax, "")} />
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
