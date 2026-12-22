"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { actionError } from "@/lib/actionError";
import { api } from "@/lib/api";
import { type ClaimResult, type Evidence, type Extraction, fySchema } from "@/lib/schemas";

type Result<T> = { ok: true; data: T } | { ok: false; message: string };
const base = z.object({ companyId: z.number().int().positive(), fy: fySchema });

async function attempt<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    return { ok: false, message: actionError(e)?.message ?? "Something went wrong" };
  }
}

export async function askCopilot(input: { companyId: number; fy: string; question: string }) {
  return attempt(async () => {
    const i = base.extend({ question: z.string().trim().min(3, "Type a question").max(2000) }).parse(input);
    return (await api.copilot(i.companyId, i.fy, i.question)).answer;
  });
}

export async function checkClaim(input: { companyId: number; fy: string; claim: string }): Promise<Result<ClaimResult>> {
  return attempt(async () => {
    const i = base.extend({ claim: z.string().trim().min(5, "Type the claim to check").max(1000) }).parse(input);
    return api.checkClaim(i.companyId, i.fy, i.claim);
  });
}

export async function draftSection(input: { companyId: number; fy: string; section: string }) {
  return attempt(async () => {
    const i = base.extend({ section: z.string().min(1).max(60) }).parse(input);
    return (await api.draft(i.companyId, i.fy, i.section)).text;
  });
}

export async function readDocument(input: {
  companyId: number;
  fy: string;
  filename: string;
  text: string;
}): Promise<Result<Extraction>> {
  return attempt(async () => {
    const i = base
      .extend({
        filename: z.string().trim().min(1, "Give the document a name").max(200),
        text: z.string().trim().min(5, "Paste the text of the bill or register").max(200_000),
      })
      .parse(input);
    const doc = await api.addDocument(i.companyId, i.filename, i.text);
    return api.extract(i.companyId, doc.id);
  });
}

export type FileReading = { document: Evidence; extraction: Extraction | null };

/**
 * Uploads a bill (PDF, photo, text) as evidence, then reads values from it when it has readable text.
 * A scan or photo without AI mode is still kept as evidence; extraction is then skipped.
 */
export async function readFile(form: FormData): Promise<Result<FileReading>> {
  return attempt(async () => {
    const i = base
      .extend({
        file: z
          .instanceof(File, { message: "Choose a file first" })
          .refine((f) => f.size > 0, "Choose a file first")
          .refine((f) => f.size <= 4_000_000, "File too large (max 4 MB)"),
      })
      .parse({ companyId: Number(form.get("companyId")), fy: form.get("fy"), file: form.get("file") });
    const document = await api.uploadDocument(i.companyId, i.file);
    if (document.text_chars === 0) return { document, extraction: null };
    return { document, extraction: await api.extract(i.companyId, document.id) };
  });
}

export async function saveExtracted(input: {
  companyId: number;
  fy: string;
  documentId: number;
  items: { metric_code: string; value: number }[];
}) {
  return attempt(async () => {
    const i = base
      .extend({
        documentId: z.number().int().positive(),
        items: z
          .array(z.object({ metric_code: z.string().min(1), value: z.number().min(0, "Values cannot be negative") }))
          .min(1, "Keep at least one value"),
      })
      .parse(input);
    const saved = await api.applyExtracted(i.companyId, i.documentId, i.fy, i.items);
    refresh();
    return saved.length;
  });
}
