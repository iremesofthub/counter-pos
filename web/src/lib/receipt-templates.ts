export const RECEIPT_TEMPLATES = [
  { id: "classic", label: "Classic", description: "Compact receipt with order, payment and Wi-Fi details." },
  { id: "cafe", label: "Café", description: "Logo header, item table, subtotal, payment block and QR code." },
  { id: "proforma", label: "Proforma invoice", description: "Till-roll bill with logo, TIN, MoMo Pay, table and server, for businesses that issue the official receipt on EBM." },
] as const;

export type ReceiptTemplate = (typeof RECEIPT_TEMPLATES)[number]["id"];

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplate = "classic";

/** Old printer settings have no template: they keep the classic receipt. */
export function normalizeReceiptTemplate(value: unknown): ReceiptTemplate {
  return RECEIPT_TEMPLATES.some((template) => template.id === value) ? (value as ReceiptTemplate) : DEFAULT_RECEIPT_TEMPLATE;
}
