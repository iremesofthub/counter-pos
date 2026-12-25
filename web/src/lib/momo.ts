import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * MTN MoMo (MADAPI) server credentials. Never import this from a Client Component:
 * the consumer key and secret stay on the server and are only exchanged for a short-lived token.
 */
export type MomoConfig = {
  configured: boolean;
  consumerKey: string;
  consumerSecret: string;
  baseUrl: string;
  countryCode: string;
};

export type MomoToken = {
  accessToken: string;
  tokenType: string;
  expiresIn: number | null;
};

export class MomoError extends Error {
  readonly upstreamStatus: number | null;
  readonly upstreamBody: unknown;

  constructor(message: string, upstreamStatus: number | null = null, upstreamBody: unknown = null) {
    super(message);
    this.name = "MomoError";
    this.upstreamStatus = upstreamStatus;
    this.upstreamBody = upstreamBody;
  }
}

export const DEFAULT_MOMO_BASE_URL = "https://api.mtn.com/v1";
export const DEFAULT_MOMO_COUNTRY_CODE = "RW";

/** Reads the `KEY=value` lines of an env file. Values may be quoted. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const equals = line.indexOf("=");
    if (equals <= 0) continue;
    const key = line.slice(0, equals).trim();
    let value = line.slice(equals + 1).trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/** The project keeps service keys in the repo-root `env.local`; Next loads `web/.env.local`. */
function readEnvironmentFiles(): Record<string, string> {
  const override = process.env.MOMO_ENV_FILE?.trim();
  const cwd = process.cwd();
  const candidates = override
    ? [resolve(/*turbopackIgnore: true*/ cwd, override)]
    : [
      resolve(/*turbopackIgnore: true*/ cwd, "..", "env.local"),
      resolve(/*turbopackIgnore: true*/ cwd, "env.local"),
      resolve(/*turbopackIgnore: true*/ cwd, "web", "env.local"),
    ];
  const merged: Record<string, string> = {};
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      for (const [key, value] of Object.entries(parseEnvFile(readFileSync(file, "utf8")))) {
        if (!(key in merged)) merged[key] = value;
      }
    } catch {
      // An unreadable env file should not crash the route; the status check reports missing keys.
    }
  }
  return merged;
}

/** Real process environment wins over env files, so hosting settings can override local keys. */
export function resolveMomoConfig(env: Record<string, string | undefined>, file: Record<string, string> = {}): MomoConfig {
  const pick = (key: string) => (env[key]?.trim() || file[key]?.trim() || "");
  const consumerKey = pick("MOMO_CONSUMER_KEY");
  const consumerSecret = pick("MOMO_CONSUMER_SECRET");
  const baseUrl = (pick("MOMO_API_BASE_URL") || DEFAULT_MOMO_BASE_URL).replace(/\/+$/, "");
  const countryCode = pick("MOMO_COUNTRY_CODE") || DEFAULT_MOMO_COUNTRY_CODE;
  return {
    configured: Boolean(consumerKey && consumerSecret),
    consumerKey,
    consumerSecret,
    baseUrl,
    countryCode,
  };
}

export function readMomoConfig(): MomoConfig {
  return resolveMomoConfig(process.env, readEnvironmentFiles());
}

/** MTN's gateway sometimes leaves a trailing comma in its JSON error bodies. */
function parseJsonLoose(text: string): unknown {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON.parse(text.replace(/,\s*([}\]])/g, "$1"));
    } catch {
      return null;
    }
  }
}

/** Turns MTN's various error shapes into one short message without echoing credentials. */
export function describeUpstreamError(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const b = body as Record<string, unknown>;
  const fields = [b.statusMessage, b.faultMessage, b.supportMessage, b.error_description, b.error, b.Error, b.message, b.ErrorCode];
  const messages = fields
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());
  const unique = [...new Set(messages)];
  return unique.join(" — ").slice(0, 400);
}

/** Exchanges the app's consumer key/secret for a bearer token (OAuth2 client credentials). */
export async function requestAccessToken(config: MomoConfig, fetchImpl: typeof fetch = fetch): Promise<MomoToken> {
  if (!config.configured) {
    throw new MomoError("Set MOMO_CONSUMER_KEY and MOMO_CONSUMER_SECRET in env.local.");
  }

  let response: Response;
  try {
    response = await fetchImpl(`${config.baseUrl}/oauth/access_token?grant_type=client_credentials`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: config.consumerKey,
        client_secret: config.consumerSecret,
      }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "network error";
    throw new MomoError(`Could not reach MTN: ${reason}`);
  }

  const text = await response.text();
  const body = parseJsonLoose(text);

  if (!response.ok) {
    const detail = describeUpstreamError(body) || text.trim().slice(0, 200);
    throw new MomoError(
      `MTN rejected the token request (HTTP ${response.status})${detail ? `: ${detail}` : "."}`,
      response.status,
      body,
    );
  }

  const payload = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const accessToken = typeof payload.access_token === "string" ? payload.access_token : "";
  if (!accessToken) {
    throw new MomoError("MTN returned no access token.", response.status, body);
  }
  const expires = Number(payload.expires_in);
  return {
    accessToken,
    tokenType: typeof payload.token_type === "string" && payload.token_type ? payload.token_type : "Bearer",
    expiresIn: Number.isFinite(expires) && expires > 0 ? expires : null,
  };
}
