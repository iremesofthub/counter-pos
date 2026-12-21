export type PhoneCountry = {
  code: string;
  name: string;
  dial: string;
  nationalLength: number;
};

/** Calling codes for Rwanda and its neighbours; the first entry is the default. */
export const PHONE_COUNTRIES: readonly PhoneCountry[] = [
  { code: "RW", name: "Rwanda", dial: "250", nationalLength: 9 },
  { code: "BI", name: "Burundi", dial: "257", nationalLength: 8 },
  { code: "CD", name: "DR Congo", dial: "243", nationalLength: 9 },
  { code: "KE", name: "Kenya", dial: "254", nationalLength: 9 },
  { code: "SS", name: "South Sudan", dial: "211", nationalLength: 9 },
  { code: "TZ", name: "Tanzania", dial: "255", nationalLength: 9 },
  { code: "UG", name: "Uganda", dial: "256", nationalLength: 9 },
];

export const DEFAULT_PHONE_COUNTRY = PHONE_COUNTRIES[0];

export function findPhoneCountry(code: string): PhoneCountry {
  return PHONE_COUNTRIES.find((country) => country.code === code) ?? DEFAULT_PHONE_COUNTRY;
}

/** Splits a stored phone value (local or international) into a country and national digits. */
export function parsePhone(value: string): { country: string; digits: string } {
  const text = value.trim();
  const international = text.startsWith("+") ? text.slice(1) : text.startsWith("00") ? text.slice(2) : "";
  if (international) {
    const all = international.replace(/\D/g, "");
    const match = PHONE_COUNTRIES.find((country) => all.startsWith(country.dial));
    if (match) return { country: match.code, digits: all.slice(match.dial.length, match.dial.length + match.nationalLength) };
    return { country: DEFAULT_PHONE_COUNTRY.code, digits: all.slice(0, DEFAULT_PHONE_COUNTRY.nationalLength) };
  }
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("250") && digits.length > DEFAULT_PHONE_COUNTRY.nationalLength) digits = digits.slice(3);
  else if (digits.startsWith("0") && digits.length > DEFAULT_PHONE_COUNTRY.nationalLength) digits = digits.slice(1);
  return { country: DEFAULT_PHONE_COUNTRY.code, digits: digits.slice(0, DEFAULT_PHONE_COUNTRY.nationalLength) };
}

/** Spaces digits for reading: 788 123 456. */
export function formatNationalDigits(digits: string): string {
  const clean = digits.replace(/\D/g, "");
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
}

/** What the Settings form stores and the receipt prints. Empty stays empty. */
export function composePhone(countryCode: string, nationalDigits: string): string {
  const country = findPhoneCountry(countryCode);
  const digits = nationalDigits.replace(/\D/g, "").slice(0, country.nationalLength);
  return digits ? `+${country.dial} ${formatNationalDigits(digits)}` : "";
}

/**
 * Handles one change in the national number box, including pasted international
 * numbers and a local number typed with its leading 0.
 */
export function typedNational(value: string, countryCode: string): { country: string; digits: string } {
  const country = findPhoneCountry(countryCode);
  const text = value.trim();
  if (text.startsWith("+") || text.startsWith("00")) {
    const parsed = parsePhone(text);
    const next = findPhoneCountry(parsed.country);
    return { country: next.code, digits: parsed.digits.slice(0, next.nationalLength) };
  }
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("0") && digits.length === country.nationalLength + 1) digits = digits.slice(1);
  else if (digits.startsWith(country.dial) && digits.length === country.dial.length + country.nationalLength) digits = digits.slice(country.dial.length);
  return { country: country.code, digits: digits.slice(0, country.nationalLength) };
}

/** Empty is valid because the phone is optional; a partial or trunk-prefixed number is not. */
export function isPhoneComplete(value: string): boolean {
  const { country, digits } = parsePhone(value);
  if (!digits) return true;
  return digits.length === findPhoneCountry(country).nationalLength && !digits.startsWith("0");
}
