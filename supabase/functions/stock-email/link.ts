// The "Download Excel" link in the Close day email. It is signed by the server, so it opens one saved sheet
// of one business until it expires, and nothing else. Anyone who is forwarded the email can use it.

const DAYS = 30;

const keyOf = (secret: string) =>
  crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const signed = (business: string, sheet: string, expires: number) => new TextEncoder().encode(JSON.stringify([business, sheet, expires]));

export async function excelLink(base: string, secret: string, business: string, sheet: string, now = Date.now()): Promise<string> {
  const expires = now + DAYS * 86_400_000;
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await keyOf(secret), signed(business, sheet, expires)));
  const sig = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${base}?${new URLSearchParams({ business, sheet, expires: String(expires), sig })}`;
}

/** The sheet a link asks for, if the server signed it and it has not expired. */
export async function readExcelLink(url: URL, secret: string, now = Date.now()): Promise<{ business: string; sheet: string } | null> {
  const [business, sheet, expires, sig] = ["business", "sheet", "expires", "sig"].map((k) => url.searchParams.get(k) ?? "");
  if (!/^[0-9a-f]{64}$/.test(sig) || !(Number(expires) > now)) return null;
  const mac = Uint8Array.from(sig.match(/../g)!, (h) => parseInt(h, 16));
  const ok = await crypto.subtle.verify("HMAC", await keyOf(secret), mac, signed(business, sheet, Number(expires)));
  return ok ? { business, sheet } : null;
}
