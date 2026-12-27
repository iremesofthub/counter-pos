// Sign-in takes an email, a phone number or a username. Supabase only signs up by email here,
// so a phone number or username is kept as a stand-in address that never receives mail.
// Nothing is verified at sign-up for now (migration no_signup_verification).
const HOST = "counter-pos-neon.vercel.app";
const STAND_IN = new RegExp(`@(phone|user)\\.${HOST.replaceAll(".", "\\.")}$`);

/** The Supabase email for what was typed, or "" when it is none of the three. */
export function loginEmail(typed: string): string {
  const value = typed.trim().toLowerCase();
  if (value.includes("@")) return value;
  if (/^\+?[\d\s()-]+$/.test(value)) {
    // +250 790 408 987 and 0790408987 are the same person.
    const digits = value.replace(/\D/g, "").replace(/^250(?=\d{9}$)/, "0");
    return digits.length >= 9 && digits.length <= 15 ? `${digits}@phone.${HOST}` : "";
  }
  return /^(?=.*[a-z])[a-z0-9._-]{3,30}$/.test(value) && !/^\.|\.$|\.\./.test(value) ? `${value}@user.${HOST}` : "";
}

export const isStandIn = (email: string) => STAND_IN.test(email);

/** What to show a person: their phone number or username, not the stand-in address. */
export const loginName = (email: string) => email.replace(STAND_IN, "");
