import { describe, expect, it } from "vitest";

import {
  NOT_REPORTED,
  describeChange,
  formatInrCrore,
  formatNumber,
  formatPct,
  frameworkLabel,
  percentChange,
} from "@/lib/format";

describe("formatNumber", () => {
  it("uses Indian digit grouping", () => {
    expect(formatNumber(7299.7)).toBe("7,299.7");
    expect(formatNumber(8360.5)).toBe("8,360.5");
    expect(formatNumber(1234567.25, 2)).toBe("12,34,567.25");
  });
  it("shows missing values as Not reported, but keeps real zeros", () => {
    expect(formatNumber(null)).toBe(NOT_REPORTED);
    expect(formatNumber(undefined)).toBe(NOT_REPORTED);
    expect(formatNumber(0)).toBe("0.0");
  });
});

describe("formatPct and formatInrCrore", () => {
  it("formats percentages", () => {
    expect(formatPct(22.6)).toBe("22.6%");
    expect(formatPct(null)).toBe(NOT_REPORTED);
  });
  it("converts rupees to crore", () => {
    expect(formatInrCrore(4_750_000_000)).toBe("INR 475.00 crore");
    expect(formatInrCrore(null)).toBe(NOT_REPORTED);
  });
});

describe("year-on-year change", () => {
  it("matches the backend's -9.7% for its test company", () => {
    // 8,080.56 -> 7,299.7 tCO2e (FY2024-25 -> FY2025-26)
    expect(describeChange(percentChange(7299.7, 8080.56))).toEqual({
      text: "9.7% lower",
      direction: "down",
    });
  });
  it("handles increases, no change and a zero base", () => {
    expect(describeChange(12.34)).toEqual({ text: "12.3% higher", direction: "up" });
    expect(describeChange(0.01)).toEqual({ text: "No change", direction: "flat" });
    expect(percentChange(10, 0)).toBeNull();
    expect(describeChange(null)).toBeNull();
  });
});

describe("frameworkLabel", () => {
  it("names known frameworks and tidies unknown ones", () => {
    expect(frameworkLabel("BRSR_CORE")).toBe("BRSR Core");
    expect(frameworkLabel("TCFD_IFRS_S2")).toBe("TCFD / IFRS S2");
    expect(frameworkLabel("NEW_THING")).toBe("NEW THING");
  });
});

describe("reference values", () => {
  it("shows a factor exactly as entered, without padding", async () => {
    const { formatFactor } = await import("@/lib/format");
    expect(formatFactor(2.68)).toBe("2.68");
    expect(formatFactor(0.727)).toBe("0.727");
    expect(formatFactor(1850)).toBe("1,850");
    expect(formatFactor(null)).toBe(NOT_REPORTED);
  });
});
