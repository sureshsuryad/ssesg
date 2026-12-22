import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import evidence from "../fixtures/evidence.json";
import extract from "../fixtures/extract.json";
import preview from "../fixtures/import_preview.json";
import { errorMessage } from "@/lib/api";
import { previousFy } from "@/lib/format";
import { evidenceSchema, extractSchema, importResultSchema } from "@/lib/schemas";

describe("faster data input (fixtures produced by the real API)", () => {
  it("parses an uploaded bill with its fingerprint", () => {
    const doc = evidenceSchema.parse(evidence);
    expect(doc.text_source).toBe("pdf_text");
    expect(doc.sha256).toHaveLength(64);
  });

  it("keeps the grounding result of every extracted value", () => {
    const ex = extractSchema.parse(extract);
    expect(ex.items.length).toBeGreaterThan(0);
    expect(ex.items.every((i) => i.grounded)).toBe(true);
    expect(extractSchema.parse({ document_id: 1, mode: "x", items: [{ metric_code: "A", value: 1 }] }).items[0].grounded).toBe(false);
  });

  it("parses an import preview with row errors", () => {
    const r = importResultSchema.parse(preview);
    expect([r.create, r.update, r.unchanged, r.saved]).toEqual([1, 1, 1, 0]);
    expect(r.errors).toEqual([{ row: 5, metric_code: "NOPE", error: expect.stringContaining("Unknown metric_code") }]);
  });

  it("explains a refused import in one sentence", () => {
    const body = { detail: { message: "2 row(s) have errors.", errors: [{ row: 3, error: "Not a number" }] } };
    expect(errorMessage(body, 422)).toBe("2 row(s) have errors. row 3: Not a number");
  });

  it("finds the previous financial year", () => {
    expect(previousFy("FY2025-26")).toBe("FY2024-25");
    expect(previousFy("FY2000-01")).toBe("FY1999-00");
  });
});

import evidenceQuality from "../fixtures/evidence_quality.json";
import { dashboardSchema, evidenceQualitySchema } from "@/lib/schemas";
import dashboardFixture from "../fixtures/dashboard.json";

describe("evidence quality (fixture produced by the real API)", () => {
  it("parses levels, counts and the list to improve, emission inputs first", () => {
    const q = evidenceQualitySchema.parse(evidenceQuality);
    expect(q.counts.evidenced).toBe(1);
    expect(q.levels.map((l) => l.level)).toEqual(["verified", "evidenced", "entered", "estimated"]);
    expect(q.to_improve[0].drives_emissions).toBe(true);
    expect(q.to_improve.every((v) => v.level === "entered" || v.level === "estimated")).toBe(true);
  });

  it("reads the evidence summary on the dashboard", () => {
    const d = dashboardSchema.parse(dashboardFixture);
    expect(d.evidence?.emission_inputs_evidenced).toBe(1);
  });
});
