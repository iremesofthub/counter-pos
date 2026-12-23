import { describe, expect, it } from "vitest";
import { readMomoConfig, requestAccessToken } from "./momo";

describe("MoMo integration test with real credentials", () => {
  it("should successfully get access token with real credentials", async () => {
    const config = readMomoConfig();
    console.log('Testing with config:', {
      configured: config.configured,
      consumerKey: config.consumerKey.substring(0, 10) + '...',
      baseUrl: config.baseUrl,
      countryCode: config.countryCode
    });
    
    expect(config.configured).toBe(true);
    
    const token = await requestAccessToken(config);
    
    expect(token.accessToken).toBeDefined();
    expect(token.accessToken.length).toBeGreaterThan(0);
    expect(token.tokenType).toBeDefined();
    console.log('Token received successfully:', {
      accessToken: token.accessToken.substring(0, 20) + '...',
      tokenType: token.tokenType,
      expiresIn: token.expiresIn
    });
  });
});