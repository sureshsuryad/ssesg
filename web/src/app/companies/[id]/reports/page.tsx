import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { fetchOr, loadCompany } from "@/lib/companyContext";
import { formatPct, frameworkLabel } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

const REPORTS = [
  {
    kind: "brsr",
    title: "BRSR draft",
    text: "SEBI Business Responsibility and Sustainability Report: Section A basics and Section C principle tables, filled from your data.",
  },
  {
    kind: "gri",
    title: "GRI content index",
    text: "Every GRI disclosure with its value, ready to paste into your sustainability report.",
  },
  {
    kind: "tcfd",
    title: "TCFD / IFRS S2 summary",
    text: "Governance, Strategy, Risk Management and Metrics & Targets, with Scope 1 and 2 and the scenario results.",
  },
] as const;

async function Content({
  params,
  searchParams,
}: Pick<PageProps<"/companies/[id]/reports">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const yearsRes = await fetchOr(() => api.years(ctx.id));
  if ("problem" in yearsRes) return <ApiProblem message={yearsRes.problem} />;
  const years = yearsRes.data;
  {
    if (years.length === 0) {
      return (
        <>
          <CompanyHeader ctx={ctx} title="Reports" />
          <p className="mt-6 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
            Enter data first. Reports are built from the values on the Data entry page.
          </p>
        </>
      );
    }
    const sp = await searchParams;
    const requested = fySchema.safeParse(sp.fy);
    const fy = requested.success && years.includes(requested.data) ? requested.data : years[years.length - 1];
    const approvedOnly = sp.approved === "1";
    const loaded = await fetchOr(() => Promise.all([api.frameworks(ctx.id, fy), api.values(ctx.id, fy)]));
    if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
    const [frameworks, values] = loaded.data;
    const approvedCount = values.filter((v) => v.status === "approved").length;
    const base = `/companies/${ctx.id}/reports`;

    return (
      <>
        <CompanyHeader ctx={ctx} title="Reports">
          <YearTabs companyId={ctx.id} years={years} current={fy} path="/reports" />
        </CompanyHeader>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Which data">
          <span className="text-gray-700">Use:</span>
          <Link
            href={`${base}?fy=${fy}`}
            aria-current={!approvedOnly ? "true" : undefined}
            className={`rounded-full border px-3 py-1 ${!approvedOnly ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "border-gray-300 bg-white text-gray-700"}`}
          >
            All entered data (draft)
          </Link>
          <Link
            href={`${base}?fy=${fy}&approved=1`}
            aria-current={approvedOnly ? "true" : undefined}
            className={`rounded-full border px-3 py-1 ${approvedOnly ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "border-gray-300 bg-white text-gray-700"}`}
          >
            Approved data only ({approvedCount} of {values.length} values)
          </Link>
        </div>
        {approvedOnly && approvedCount === 0 && (
          <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            No values are approved for {fy} yet, so approved-only reports cannot be made. Approve values on the
            Approvals page first.
          </p>
        )}

        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {REPORTS.map((r) => (
            <li key={r.kind} className="flex flex-col rounded-lg border border-gray-200 bg-white p-5">
              <h2 className="font-semibold text-gray-900">{r.title}</h2>
              <p className="mt-2 flex-1 text-sm text-gray-600">{r.text}</p>
              <a
                href={`${base}/download/${r.kind}?fy=${fy}&approved=${approvedOnly ? 1 : 0}`}
                download
                data-testid={`download-${r.kind}`}
                className={`mt-4 inline-flex justify-center rounded-md px-4 py-2 text-sm font-medium ${
                  approvedOnly && approvedCount === 0
                    ? "pointer-events-none bg-gray-100 text-gray-400"
                    : "bg-emerald-700 text-white hover:bg-emerald-800"
                }`}
              >
                Download Word file
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-gray-500">
          Fields with no data say &ldquo;Not reported&rdquo;. Drafts must be reviewed by a person before filing.
        </p>

        <h2 className="mt-10 mb-3 text-lg font-semibold text-gray-900">What is missing for {fy}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {Object.entries(frameworks).map(([key, f]) => (
            <Card key={key} title={`${frameworkLabel(key)}: ${formatPct(f.coverage_pct)} complete`}>
              <p className="text-sm text-gray-600">
                {f.filled} of {f.mapped_datapoints} data points filled.
              </p>
              {f.missing.length > 0 ? (
                <ul className="mt-3 space-y-1 text-sm">
                  {f.missing.map((m) => (
                    <li key={m.metric}>
                      <span className="text-gray-900">{m.label}</span>
                      {m.reference && <span className="text-gray-500"> · {m.reference}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-emerald-800">✓ Nothing missing.</p>
              )}
            </Card>
          ))}
        </div>
      </>
    );
  }
}

export default function ReportsPage({ params, searchParams }: PageProps<"/companies/[id]/reports">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading reports…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
