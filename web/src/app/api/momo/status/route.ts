import { connection, NextResponse } from "next/server";
import { MomoError, readMomoConfig, requestAccessToken } from "@/lib/momo";

/**
 * Checks the server's MoMo setup: GET /api/momo/status.
 * Returns whether keys are configured and whether MTN accepts them; never returns the keys or token.
 */
export async function GET() {
  await connection();
  const config = readMomoConfig();
  const base = {
    configured: config.configured,
    baseUrl: config.baseUrl,
    countryCode: config.countryCode,
  };
  const headers = { "cache-control": "no-store" };

  if (!config.configured) {
    return NextResponse.json(
      { ...base, ok: false, error: "Set MOMO_CONSUMER_KEY and MOMO_CONSUMER_SECRET in env.local." },
      { status: 503, headers },
    );
  }

  try {
    const token = await requestAccessToken(config);
    return NextResponse.json(
      { ...base, ok: true, tokenType: token.tokenType, expiresIn: token.expiresIn },
      { headers },
    );
  } catch (error) {
    const upstreamStatus = error instanceof MomoError ? error.upstreamStatus : null;
    return NextResponse.json(
      {
        ...base,
        ok: false,
        upstreamStatus,
        error: error instanceof Error ? error.message : "Could not reach MTN.",
      },
      { status: 502, headers },
    );
  }
}
