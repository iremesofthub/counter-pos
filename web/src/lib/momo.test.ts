import { describe, expect, it, vi } from "vitest";
import { MomoError, parseEnvFile, requestAccessToken, resolveMomoConfig, type MomoConfig } from "./momo";

const config: MomoConfig = {
  configured: true,
  consumerKey: "test-key",
  consumerSecret: "test-secret",
  baseUrl: "https://api.mtn.com/v1",
  countryCode: "RW",
};

describe("MoMo server configuration", () => {
  it("reads KEY=value lines and ignores comments, blanks and quotes", () => {
    const parsed = parseEnvFile([
      "# comment",
      "",
      "MOMO_CONSUMER_KEY=abc123",
      'MOMO_CONSUMER_SECRET="s3cr3t"',
      "IGNORED_LINE",
    ].join("\n"));

    expect(parsed).toEqual({ MOMO_CONSUMER_KEY: "abc123", MOMO_CONSUMER_SECRET: "s3cr3t" });
  });

  it("prefers the process environment over env.local and applies defaults", () => {
    const fromFile = { MOMO_CONSUMER_KEY: "file-key", MOMO_CONSUMER_SECRET: "file-secret", MOMO_API_BASE_URL: "https://example.test/v1/" };
    const resolved = resolveMomoConfig({ MOMO_CONSUMER_KEY: " env-key " }, fromFile);

    expect(resolved).toEqual({
      configured: true,
      consumerKey: "env-key",
      consumerSecret: "file-secret",
      baseUrl: "https://example.test/v1",
      countryCode: "RW",
    });
  });

  it("is not configured when either half of the credentials is missing", () => {
    expect(resolveMomoConfig({}, { MOMO_CONSUMER_KEY: "only-key" }).configured).toBe(false);
    expect(resolveMomoConfig({ MOMO_CONSUMER_SECRET: "only-secret" }).configured).toBe(false);
  });
});

describe("MoMo access token request", () => {
  it("posts client credentials to the MTN token endpoint", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ access_token: "token-123", token_type: "BearerToken", expires_in: "3599" }),
      { status: 200, headers: { "content-type": "application/json" } },
    ));

    const token = await requestAccessToken(config, fetchMock as unknown as typeof fetch);

    expect(token).toEqual({ accessToken: "token-123", tokenType: "BearerToken", expiresIn: 3599 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.mtn.com/v1/oauth/access_token?grant_type=client_credentials");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/x-www-form-urlencoded");
    const body = new URLSearchParams(String(init.body));
    expect(body.get("client_id")).toBe("test-key");
    expect(body.get("client_secret")).toBe("test-secret");
  });

  it("surfaces MTN's rejection message and status", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({
        statusCode: 4000,
        statusMessage: "Unauthorised.",
        faultMessage: "ClientId is Invalid, invalid_client",
        // MTN's gateway returns a trailing comma here, which JSON.parse rejects.
      }).replace("}", ",}"),
      { status: 401, headers: { "content-type": "application/json" } },
    ));

    const error = await requestAccessToken(config, fetchMock as unknown as typeof fetch).catch((e) => e);

    expect(error).toBeInstanceOf(MomoError);
    expect(error.upstreamStatus).toBe(401);
    expect(error.message).toContain("HTTP 401");
    expect(error.message).toContain("ClientId is Invalid");
    expect(error.message).not.toContain("test-secret");
  });

  it("refuses a response without an access token", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "approved" }), { status: 200 }));

    await expect(requestAccessToken(config, fetchMock as unknown as typeof fetch)).rejects.toThrow("no access token");
  });

  it("reports missing credentials without calling MTN", async () => {
    const fetchMock = vi.fn();
    const missing = { ...config, configured: false, consumerKey: "", consumerSecret: "" };

    await expect(requestAccessToken(missing, fetchMock as unknown as typeof fetch)).rejects.toThrow("MOMO_CONSUMER_KEY");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
