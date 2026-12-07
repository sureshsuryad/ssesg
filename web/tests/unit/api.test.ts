import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ApiError, baseUrl } from "@/lib/api";

describe("baseUrl (API_URL check)", () => {
  it("accepts a normal address and trims spaces and trailing slashes", () => {
    expect(baseUrl("https://esg-compass-api.onrender.com")).toBe(
      "https://esg-compass-api.onrender.com",
    );
    expect(baseUrl("  https://esg-compass-api.onrender.com/  ")).toBe(
      "https://esg-compass-api.onrender.com",
    );
  });

  it("falls back to the local API when API_URL is empty", () => {
    expect(baseUrl(undefined)).toBe("http://localhost:8000");
    expect(baseUrl("")).toBe("http://localhost:8000");
  });

  it("refuses to fall back to localhost on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    try {
      expect(() => baseUrl("")).toThrow(/API_URL is not set/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("explains a value that is not a web address", () => {
    expect(() => baseUrl("esg-compass-api.onrender.com")).toThrow(ApiError);
    expect(() => baseUrl("2a1VjGoEbfNyg")).toThrow(/not a valid web address/);
    expect(() => baseUrl("ftp://example.com")).toThrow(/http/);
  });
});
