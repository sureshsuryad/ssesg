import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader } from "@/components/CompanyHeader";
import { EvidenceBadge } from "@/components/EvidenceBadge";
import { MeterList } from "@/components/MeterList";
import { StatTile } from "@/components/StatTile";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, formatNumber, formatPct, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

import { AttachForm } from "./AttachForm";

const SOURCE_LABELS: Record<string, string> = {
  plain: "Text file",
  pdf_text: "PDF",
  ai_ocr: "Scan read by AI",
  none: "Scan or photo",
  pasted: "Pasted text",
};

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/evidence">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const requested = fySchema.safeParse((await searchParams).fy);
  const loaded = await fetchOr(async () => {
    const [years, documents] = await Promise.all([api.years(ctx.id), api.documents(ctx.id)]);
    const fy = requested.success ? requested.data : defaultYear(years);
    return { years, documents, fy, quality: await api.evidenceQuality(ctx.id, fy) };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, documents, fy, quality } = loaded.data;
  const canEdit = can(ctx.access.role, "data_entry");
  const attachable = documents.filter((d) => d.doc_type !== "import");

  return (
    <>
      <CompanyHeader ctx={ctx} title="Evidence" />
      <p className="mt-1 max-w-3xl text-sm text-gray-600">
        What backs each number. An auditor or assurance provider will ask for the bill, invoice or register behind
        every figure, starting with the ones that feed your emissions.
      </p>
      <div className="mt-4">
        <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/evidence" />
      </div>

      {quality.total === 0 ? (
        <p className="mt-6 rounded-md bg-gray-50 p-4 text-sm text-gray-700">
          No values entered for {fy} yet.{" "}
          <Link href={`/companies/${ctx.id}/data?fy=${fy}`} className="font-medium underline">
            Open data entry
          </Link>
        </p>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatTile
              label="Backed by a document"
              value={formatPct(quality.evidence_coverage_pct)}
              unit={`of ${quality.total} values`}
              testId="evidence-coverage"
            />
            <StatTile
              label="Verified (document + approved)"
              value={formatPct(quality.verified_pct)}
              unit="of values"
              testId="evidence-verified"
            />
            <StatTile
              label="Emission inputs with a document"
              value={`${quality.emission_inputs_evidenced} of ${quality.emission_inputs}`}
              unit="values"
              testId="evidence-emission-inputs"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
            <Card title="Values by evidence level">
              <MeterList
                label="Share of values at each evidence level"
                rows={quality.levels.map((l) => ({
                  name: l.label,
                  value: l.share_pct,
                  display: `${l.count} · ${formatPct(l.share_pct)}`,
                }))}
              />
              <dl className="mt-4 space-y-1 text-xs text-gray-600">
                {quality.levels.map((l) => (
                  <div key={l.level}>
                    <dt className="inline font-medium text-gray-800">{l.label}: </dt>
                    <dd className="inline">{l.help}.</dd>
                  </div>
                ))}
              </dl>
            </Card>

            <Card title={`Values without a document (${quality.to_improve.length})`} className="lg:col-span-2">
              {quality.to_improve.length === 0 ? (
                <p className="text-sm text-emerald-800">Every value for {fy} is backed by a document.</p>
              ) : (
                <>
                  <p className="mb-3 text-sm text-gray-600">
                    Emission inputs are listed first.{" "}
                    {canEdit && (
                      <>
                        Upload the bill on the{" "}
                        <Link href={`/companies/${ctx.id}/assistant?fy=${fy}`} className="underline">
                          AI assistant
                        </Link>{" "}
                        page, then attach it here.
                      </>
                    )}
                  </p>
                  <ul className="divide-y divide-gray-100 rounded-md border border-gray-200" data-testid="evidence-missing">
                    {quality.to_improve.map((v) => (
                      <li key={v.id} className="grid gap-2 p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                        <div className="text-sm">
                          <p className="font-medium text-gray-900">
                            {v.label}
                            {v.drives_emissions && (
                              <span className="ml-2 text-xs font-normal text-gray-500">feeds emissions</span>
                            )}
                          </p>
                          <p className="text-xs text-gray-600">
                            {formatNumber(v.value)} {v.unit} · <EvidenceBadge level={v.level} />
                          </p>
                        </div>
                        {canEdit && attachable.length > 0 && (
                          <div className="sm:w-80">
                            <AttachForm companyId={ctx.id} valueId={v.id} label={v.label} documents={attachable} />
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {canEdit && attachable.length === 0 && (
                    <p className="mt-3 text-sm text-gray-600">No documents uploaded yet.</p>
                  )}
                </>
              )}
            </Card>
          </div>
        </>
      )}

      <Card title={`Documents (${documents.length})`} className="mt-6">
        {documents.length === 0 ? (
          <p className="text-sm text-gray-600">No bills or registers uploaded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm" data-testid="evidence-documents">
              <thead className="text-left text-xs text-gray-600">
                <tr>
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">File</th>
                  <th className="py-2 pr-3">Kind</th>
                  <th className="py-2 pr-3">Uploaded by</th>
                  <th className="py-2 pr-3">Fingerprint (SHA-256)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {documents.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 pr-3 tabular-nums text-gray-500">{d.id}</td>
                    <td className="py-2 pr-3">
                      <a href={`/companies/${ctx.id}/evidence/${d.id}`} className="text-emerald-800 underline">
                        {d.filename}
                      </a>
                    </td>
                    <td className="py-2 pr-3">
                      {d.doc_type === "import" ? "Import spreadsheet" : (SOURCE_LABELS[d.text_source] ?? d.text_source)}
                    </td>
                    <td className="py-2 pr-3">{d.uploaded_by}</td>
                    <td className="py-2 pr-3 font-mono text-xs text-gray-600">
                      {d.sha256 ? `${d.sha256.slice(0, 16)}…` : "No file (pasted text)"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

export default function EvidencePage({ params, searchParams }: PageProps<"/companies/[id]/evidence">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading evidence…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
