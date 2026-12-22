"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import { Card } from "@/components/Card";
import { Button, Field, Input, Select, inputClass } from "@/components/ui";
import type { ClaimResult, Extraction, Metric } from "@/lib/schemas";

import { askCopilot, checkClaim, draftSection, readDocument, readFile, saveExtracted } from "./actions";

const SECTION_LABELS: Record<string, string> = {
  brsr_section_b: "BRSR Section B: management and process",
  tcfd_governance: "TCFD Governance",
  tcfd_strategy: "TCFD Strategy",
  tcfd_risk_management: "TCFD Risk management",
  sustainability_summary: "One-page sustainability summary",
};
const VERDICTS: Record<string, { text: string; style: string }> = {
  supported: { text: "✓ Supported by your data", style: "bg-emerald-50 text-emerald-900" },
  not_supported: { text: "✗ Not supported by your data", style: "bg-red-50 text-red-800" },
  cannot_verify: { text: "? Cannot be checked with the data entered", style: "bg-amber-50 text-amber-900" },
};

function Problem({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
      {message}
    </p>
  );
}

export function Assistant({
  companyId,
  fy,
  mode,
  sections,
  metrics,
  canEnter,
}: {
  companyId: number;
  fy: string;
  mode: "claude" | "offline";
  sections: string[];
  metrics: Metric[];
  canEnter: boolean;
}) {
  return (
    <div className="space-y-4">
      <p className="rounded-md bg-gray-100 p-3 text-sm text-gray-700">
        {mode === "claude"
          ? "AI mode: answers come from Claude, using only this company's own figures."
          : "Offline mode: answers come from built-in rules, not an AI model. Add an Anthropic API key to the API to switch on Claude."}{" "}
        The assistant never invents figures and never approves data.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Copilot companyId={companyId} fy={fy} />
        <ClaimChecker companyId={companyId} fy={fy} />
      </div>
      <Drafter companyId={companyId} fy={fy} sections={sections} />
      <DocumentReader companyId={companyId} fy={fy} metrics={metrics} canEnter={canEnter} />
    </div>
  );
}

function Copilot({ companyId, fy }: { companyId: number; fy: string }) {
  const [question, setQuestion] = useState("What are our Scope 1 and 2 emissions?");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card title="Ask about your data">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await askCopilot({ companyId, fy, question });
            if (r.ok) {
              setAnswer(r.data);
              setError(null);
            } else setError(r.message);
          });
        }}
      >
        <Field label="Question">
          <Input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Thinking…" : "Ask"}
        </Button>
        <Problem message={error} />
        {answer && (
          <p className="rounded-md bg-emerald-50 p-3 text-sm whitespace-pre-line text-emerald-950" data-testid="copilot-answer">
            {answer}
          </p>
        )}
      </form>
    </Card>
  );
}

function ClaimChecker({ companyId, fy }: { companyId: number; fy: string }) {
  const [claim, setClaim] = useState("We cut our emissions by 15% this year");
  const [result, setResult] = useState<ClaimResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card title="Check a public claim (greenwashing guard)">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await checkClaim({ companyId, fy, claim });
            if (r.ok) {
              setResult(r.data);
              setError(null);
            } else setError(r.message);
          });
        }}
      >
        <Field label="Claim you plan to publish">
          <Input value={claim} onChange={(e) => setClaim(e.target.value)} maxLength={1000} />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Check claim"}
        </Button>
        <Problem message={error} />
        {result && (
          <div className={`rounded-md p-3 text-sm ${VERDICTS[result.verdict]?.style ?? "bg-gray-100"}`} data-testid="claim-result">
            <p className="font-medium">{VERDICTS[result.verdict]?.text ?? result.verdict}</p>
            <p className="mt-1">{result.reason}</p>
            {result.safer_wording && (
              <p className="mt-2">
                <span className="font-medium">Safer wording:</span> {result.safer_wording}
              </p>
            )}
          </div>
        )}
      </form>
    </Card>
  );
}

function Drafter({ companyId, fy, sections }: { companyId: number; fy: string; sections: string[] }) {
  const [section, setSection] = useState(sections[0] ?? "");
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card title="Draft a disclosure section">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await draftSection({ companyId, fy, section });
            if (r.ok) {
              setText(r.data);
              setError(null);
            } else setError(r.message);
          });
        }}
      >
        <div className="min-w-64 flex-1">
          <Field label="Section">
            <Select value={section} onChange={(e) => setSection(e.target.value)}>
              {sections.map((s) => (
                <option key={s} value={s}>
                  {SECTION_LABELS[s] ?? s}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Drafting…" : "Draft"}
        </Button>
      </form>
      <div className="mt-3 space-y-3">
        <Problem message={error} />
        {text && (
          <>
            <textarea readOnly value={text} rows={12} className={`${inputClass} font-mono text-xs`} data-testid="draft-text" />
            <p className="text-xs text-gray-500">
              A draft for a person to review. [TO CONFIRM] marks facts the data cannot show.
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

type ReviewItem = {
  metric_code: string;
  value: string;
  keep: boolean;
  evidence?: string | null;
  confidence?: number | null;
  grounded: boolean;
  warning?: string | null;
};

const TEXT_SOURCE: Record<string, string> = {
  plain: "text file",
  pdf_text: "PDF text",
  ai_ocr: "read by AI from the scan",
  none: "scan or photo, not read",
  pasted: "pasted text",
};

type Evidence = { id: number; filename: string; sha256: string | null; text_source: string; has_file: boolean };

function DocumentReader({
  companyId,
  fy,
  metrics,
  canEnter,
}: {
  companyId: number;
  fy: string;
  metrics: Metric[];
  canEnter: boolean;
}) {
  const [filename, setFilename] = useState("electricity-bill.txt");
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"file" | "text">("file");
  const fileRef = useRef<HTMLInputElement>(null);
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [documentId, setDocumentId] = useState<number | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const labels = new Map(metrics.map((m) => [m.code, `${m.label} (${m.unit})`]));

  const showItems = (docId: number, found: Extraction["items"]) => {
    setDocumentId(docId);
    // Values not found in the document start unticked: a person must look at them first.
    setItems(found.map((i) => ({ ...i, value: String(i.value), keep: i.grounded })));
    const unchecked = found.filter((i) => !i.grounded).length;
    setMessage(
      found.length
        ? {
            ok: true,
            text: `Found ${found.length} value(s)${unchecked ? `; ${unchecked} could not be matched to the document and are unticked` : ", each matched to the document"}. Check each one, then save them as drafts.`,
          }
        : { ok: false, text: "No values found in this document. Enter them on the Data entry page and link them to it." },
    );
  };

  const read = (e: React.FormEvent) => {
    e.preventDefault();
    setItems([]);
    setEvidence(null);
    start(async () => {
      if (mode === "text") {
        const r = await readDocument({ companyId, fy, filename, text });
        if (!r.ok) return setMessage({ ok: false, text: r.message });
        setEvidence({ id: r.data.document_id, filename, sha256: null, text_source: "pasted", has_file: false });
        return showItems(r.data.document_id, r.data.items);
      }
      const file = fileRef.current?.files?.[0];
      if (!file) return setMessage({ ok: false, text: "Choose a PDF, photo or text file first." });
      const form = new FormData();
      form.set("companyId", String(companyId));
      form.set("fy", fy);
      form.set("file", file);
      const r = await readFile(form);
      if (!r.ok) return setMessage({ ok: false, text: r.message });
      const { document, extraction } = r.data;
      setEvidence(document);
      if (!extraction) {
        setDocumentId(null);
        return setMessage({ ok: false, text: document.message ?? "This file has no readable text. Enter the values by hand." });
      }
      showItems(document.id, extraction.items);
    });
  };

  const save = () => {
    if (documentId === null) return;
    const kept = items.filter((i) => i.keep);
    const parsed = kept.map((i) => ({ metric_code: i.metric_code, value: Number(i.value.replaceAll(",", "")) }));
    if (parsed.some((p) => !Number.isFinite(p.value))) {
      return setMessage({ ok: false, text: "Every kept value must be a number." });
    }
    start(async () => {
      const r = await saveExtracted({ companyId, fy, documentId, items: parsed });
      if (!r.ok) return setMessage({ ok: false, text: r.message });
      setItems([]);
      setDocumentId(null);
      setText("");
      setMessage({ ok: true, text: `Saved ${r.data} draft value(s) for ${fy}, linked to the document. Submit them for approval on the Data entry page.` });
    });
  };

  return (
    <Card title={`Read a bill or register (saves drafts for ${fy})`}>
      {!canEnter ? (
        <p className="text-sm text-gray-600">Reading documents into your data needs the data entry role or higher.</p>
      ) : (
        <div className="space-y-3">
          <form onSubmit={read} className="space-y-3">
            <div role="radiogroup" aria-label="How to give the document" className="flex gap-4 text-sm">
              {(
                [
                  ["file", "Upload a file"],
                  ["text", "Paste text"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="doc-mode"
                    checked={mode === value}
                    onChange={() => setMode(value)}
                    className="accent-emerald-700"
                  />
                  {label}
                </label>
              ))}
            </div>
            {mode === "file" ? (
              <Field
                label="Bill, invoice or register (PDF, photo, or text file; max 4 MB)"
                hint="The original file is kept as evidence with its fingerprint. Scans and photos are read when AI mode is on."
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,application/pdf,image/*,text/plain,text/csv"
                  className={inputClass}
                  data-testid="evidence-file"
                />
              </Field>
            ) : (
              <>
                <Field label="Document name">
                  <Input value={filename} onChange={(e) => setFilename(e.target.value)} maxLength={200} />
                </Field>
                <Field label="Paste the text of the bill, invoice or register">
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={5}
                    className={inputClass}
                    placeholder="e.g. TANGEDCO HT bill March. Units consumed: 742,500 kWh. Diesel issued to DG sets 18,400 litres."
                  />
                </Field>
              </>
            )}
            <Button type="submit" disabled={pending}>
              {pending && documentId === null ? "Reading…" : "Read document"}
            </Button>
          </form>
          {message && (
            <p role={message.ok ? "status" : "alert"} className={`rounded-md p-3 text-sm ${message.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>
              {message.text}
              {message.ok && message.text.startsWith("Saved") && (
                <>
                  {" "}
                  <Link href={`/companies/${companyId}/data?fy=${fy}`} className="underline">
                    Open data entry
                  </Link>
                </>
              )}
            </p>
          )}
          {evidence && (
            <p className="text-xs text-gray-600" data-testid="evidence-info">
              Evidence #{evidence.id}: {evidence.filename} ({TEXT_SOURCE[evidence.text_source] ?? evidence.text_source})
              {evidence.sha256 && <> · fingerprint {evidence.sha256.slice(0, 12)}…</>}
              {evidence.has_file && (
                <>
                  {" "}
                  ·{" "}
                  <a href={`/companies/${companyId}/evidence/${evidence.id}`} className="underline">
                    Download original
                  </a>
                </>
              )}
            </p>
          )}
          {items.length > 0 && (
            <div className="space-y-3">
              <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                {items.map((item, idx) => (
                  <li key={`${item.metric_code}-${idx}`} className="grid gap-2 p-3 sm:grid-cols-[auto_1fr_10rem] sm:items-center">
                    <input
                      type="checkbox"
                      checked={item.keep}
                      aria-label={`Keep ${labels.get(item.metric_code) ?? item.metric_code}`}
                      onChange={(e) => setItems(items.map((x, j) => (j === idx ? { ...x, keep: e.target.checked } : x)))}
                      className="h-4 w-4 accent-emerald-700"
                    />
                    <div className="text-sm">
                      <p className="font-medium text-gray-900">{labels.get(item.metric_code) ?? item.metric_code}</p>
                      {item.evidence && <p className="text-xs text-gray-500">Evidence: &ldquo;{item.evidence}&rdquo;</p>}
                      {item.grounded ? (
                        <p className="text-xs font-medium text-emerald-800">✓ Found in the document</p>
                      ) : (
                        <p className="text-xs font-medium text-amber-800">⚠ {item.warning ?? "Not found in the document. Check by hand."}</p>
                      )}
                    </div>
                    <Input
                      value={item.value}
                      aria-label="Value"
                      inputMode="decimal"
                      onChange={(e) => setItems(items.map((x, j) => (j === idx ? { ...x, value: e.target.value } : x)))}
                      className="mt-0 text-right tabular-nums"
                    />
                  </li>
                ))}
              </ul>
              <Button type="button" onClick={save} disabled={pending}>
                {pending ? "Saving…" : `Save ${items.filter((i) => i.keep).length} as draft`}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
