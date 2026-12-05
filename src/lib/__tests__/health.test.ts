import { describe, expect, it, afterEach } from "vitest";
import { getAppBaseUrl, getServiceReadiness, requireEnv } from "../env";

describe("Phase 1 environment readiness", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("reports missing services cleanly without throwing", () => {
    delete process.env.DATABASE_URL;
    delete process.env.BETTER_AUTH_SECRET;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.ABLY_API_KEY;
    delete process.env.OPENAI_API_KEY;

    expect(getServiceReadiness()).toEqual({
      database: false,
      authSecret: false,
      blob: false,
      ably: false,
      openai: false,
    });
  });

  it("resolves app base url with BETTER_AUTH_URL precedence", () => {
    process.env.BETTER_AUTH_URL = "https://cricintel-live.vercel.app/";
    process.env.VERCEL_URL = "preview-123.vercel.app";
    expect(getAppBaseUrl()).toBe("https://cricintel-live.vercel.app");

    delete process.env.BETTER_AUTH_URL;
    expect(getAppBaseUrl()).toBe("https://preview-123.vercel.app");

    delete process.env.VERCEL_URL;
    expect(getAppBaseUrl()).toBe("http://localhost:3000");
  });

  it("throws descriptive error when required env var is absent", () => {
    delete process.env.DATABASE_URL;
    expect(() => requireEnv("DATABASE_URL")).toThrow("DATABASE_URL");
  });
});
