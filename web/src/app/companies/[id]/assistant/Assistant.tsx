"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { Card } from "@/components/Card";
import { Button, Field, Input, Select, inputClass } from "@/components/ui";
import type { ClaimResult, Metric } from "@/lib/schemas";

import { askCopilot, checkClaim, draftSection, readDocument, saveExtracted } from "./actions";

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

type ReviewItem = { metric_code: string; value: string; keep: boolean; evidence?: string | null; confidence?: number | null };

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
  const [documentId, setDocumentId] = useState<number | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const labels = new Map(metrics.map((m) => [m.code, `${m.label} (${m.unit})`]));

  const read = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await readDocument({ companyId, fy, filename, text });
      if (!r.ok) return setMessage({ ok: false, text: r.message });
      setDocumentId(r.data.document_id);
      setItems(r.data.items.map((i) => ({ ...i, value: String(i.value), keep: true })));
      setMessage(
        r.data.items.length
          ? { ok: true, text: `Found ${r.data.items.length} value(s). Check each one, then save them as drafts.` }
          : { ok: false, text: "No values found in this text. Enter them on the Data entry page instead." },
      );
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
            <Field label="Document name">
              <Input value={filename} onChange={(e) => setFilename(e.target.value)} maxLength={200} />
            </Field>
            <Field label="Paste the text of the bill, invoice or register" hint="Text only for now; PDF and photo reading comes later.">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                className={inputClass}
                placeholder="e.g. TANGEDCO HT bill March. Units consumed: 742,500 kWh. Diesel issued to DG sets 18,400 litres."
              />
            </Field>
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
