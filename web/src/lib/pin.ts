// PINs are kept as salted, slow hashes so a till can check them without internet.
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export const validPin = (pin: string) => /^\d{4,6}$/.test(pin);

/**
 * The password behind a PIN. Supabase needs at least six characters, so a PIN is
 * padded with a fixed word; typing the PIN on the sign-in screen is enough.
 */
export const pinPassword = (pin: string) => `counter-pin-${pin}`;

async function derive(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256);
  return hex(new Uint8Array(bits));
}

export async function hashPin(pin: string): Promise<string> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `${salt}:${await derive(pin, salt)}`;
}

export async function checkPin(pin: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  return !!hash && (await derive(pin, salt)) === hash;
}
