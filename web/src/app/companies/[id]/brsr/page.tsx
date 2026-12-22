import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader } from "@/components/CompanyHeader";
import { MeterList } from "@/components/MeterList";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, formatNumber, formatPct, selectableYears } from "@/lib/format";
import { type BrsrQuestion, fySchema, type Member } from "@/lib/schemas";

import { AnswerAction, AnswerEditor, CopyLastYear } from "./AnswerForms";

const STATE_LABEL = {
  missing: "Not answered",
  draft: "Draft",
  submitted: "Waiting for approval",
  approved: "Approved",
  rejected: "Sent back",
} as const;
const STATE_STYLE = {
  missing: "bg-gray-100 text-gray-700",
  draft: "bg-sky-50 text-sky-800",
  submitted: "bg-amber-50 text-amber-900",
  approved: "bg-emerald-50 text-emerald-800",
  rejected: "bg-red-50 text-red-800",
} as const;

function Question({
  q,
  companyId,
  fy,
  role,
  members,
}: {
  q: BrsrQuestion;
  companyId: number;
  fy: string;
  role: { write: boolean; approve: boolean };
  members: Member[];
}) {
  const a = q.answer;
  const editable = q.kind === "text" && role.write && a?.status !== "approved" && a?.status !== "submitted";
  return (
    <li className="py-4" data-testid={`brsr-${q.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-500">
            {q.ref}
            {q.core && <span className="ml-2 rounded bg-emerald-700 px-1.5 py-0.5 text-white">BRSR Core {q.core}</span>}
            {q.voluntary && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-gray-700">Voluntary</span>}
          </p>
          <p className="mt-1 text-sm text-gray-900">{q.text}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATE_STYLE[q.state]}`}>
          {STATE_LABEL[q.state]}
        </span>
      </div>
      {q.values && (
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {q.values.map((v) => (
            <div key={v.label} className="flex justify-between gap-2 border-b border-gray-50">
              <dt className="text-gray-600">{v.label}</dt>
              <dd className="tabular-nums">
                {v.value == null ? "Not reported" : `${formatNumber(v.value, 2)} ${v.unit}`}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {q.message && <p className="mt-2 text-xs text-amber-900">{q.message}</p>}
      {q.kind !== "text" && (
        <p className="mt-2 text-xs text-gray-500">
          From {q.source}.{" "}
          <Link
            className="underline"
            href={`/companies/${companyId}/${q.kind === "scope3" ? "scope3" : q.kind === "emissions" ? "" : "data"}?fy=${encodeURIComponent(fy)}`}
          >
            {q.state === "missing" ? "Enter the data" : "See the data"}
          </Link>
        </p>
      )}
      {q.kind === "text" && a && !editable && (
        <p className="mt-2 whitespace-pre-wrap rounded bg-gray-50 p-2 text-sm text-gray-800">{a.text}</p>
      )}
      {q.kind === "text" && a && (
        <p className="mt-1 text-xs text-gray-500">
          {a.owner ? `Owner ${a.owner} · ` : ""}last written by {a.updated_by}
          {a.copied_from && ` · copied from ${a.copied_from}, check before approving`}
        </p>
      )}
      {editable && <AnswerEditor key={a?.text ?? ""} companyId={companyId} fy={fy} q={q} members={members} />}
      {q.kind === "text" && a && (
        <div className="mt-2 flex flex-wrap gap-2">
          {role.write && (a.status === "draft" || a.status === "rejected") && (
            <AnswerAction companyId={companyId} fy={fy} qid={q.id} action="submit" label="Send for approval" />
          )}
          {role.approve && a.status === "submitted" && (
            <>
              <AnswerAction companyId={companyId} fy={fy} qid={q.id} action="approve" label="Approve" />
              <AnswerAction companyId={companyId} fy={fy} qid={q.id} action="reject" label="Send back" />
            </>
          )}
          {role.approve && a.status === "approved" && (
            <AnswerAction companyId={companyId} fy={fy} qid={q.id} action="reject" label="Reopen (send back)" />
          )}
        </div>
      )}
    </li>
  );
}

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/brsr">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const requested = fySchema.safeParse((await searchParams).fy);
  const write = can(ctx.access.role, "data_entry");
  const loaded = await fetchOr(async () => {
    const years = await api.years(ctx.id);
    const fy = requested.success ? requested.data : defaultYear(years);
    const [wb, members] = await Promise.all([api.brsr(ctx.id, fy), write ? api.members(ctx.id) : Promise.resolve([])]);
    return { years, fy, wb, members };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, fy, wb, members } = loaded.data;
  const role = { write, approve: can(ctx.access.role, "approver") };
  return (
    <>
      <CompanyHeader ctx={ctx} title="BRSR workbook" />
      <p className="mt-2 max-w-3xl text-sm text-gray-600">
        Every question in one place. Numbers fill themselves from approved data, emissions and Scope 3; written answers
        have an owner and need a second person to approve them. Check the wording against the current SEBI format
        before filing.
      </p>
      <div className="mt-4">
        <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/brsr" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card title="Progress">
          <p className="text-3xl font-semibold text-gray-900" data-testid="brsr-answered">
            {formatPct(wb.answered_pct)}
          </p>
          <p className="text-sm text-gray-600">
            answered · {formatPct(wb.approved_pct)} approved ({wb.total} questions)
          </p>
          <a
            href={`/companies/${ctx.id}/assurance-pack?fy=${encodeURIComponent(fy)}`}
            className="mt-4 inline-block rounded-md border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50"
          >
            Download assurance pack (ZIP)
          </a>
          <p className="mt-2 text-xs text-gray-500">
            For your assurance provider or BRSR Core assessor: values with evidence and file fingerprints, this workbook,
            the audit trail and the original bills.
          </p>
        </Card>
        <Card title="BRSR Core attributes (approved questions)" className="lg:col-span-2">
          <MeterList
            label="BRSR Core attributes"
            rows={wb.core.map((c) => ({
              name: `${c.key}. ${c.attribute}`,
              value: c.questions ? (c.approved / c.questions) * 100 : 0,
              display: `${c.approved} of ${c.questions}`,
            }))}
          />
        </Card>
      </div>
      {write && (
        <div className="mt-4">
          <CopyLastYear companyId={ctx.id} fy={fy} />
        </div>
      )}
      {wb.sections.map((s) => (
        <section key={s.key} className="mt-6 rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="font-semibold text-gray-900">
            {s.title}{" "}
            <span className="text-sm font-normal text-gray-600">
              · {s.answered} of {s.questions.length} answered, {s.approved} approved
            </span>
          </h2>
          <ul className="divide-y divide-gray-100">
            {s.questions.map((q) => (
              <Question key={q.id} q={q} companyId={ctx.id} fy={fy} role={role} members={members} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export default function BrsrPage({ params, searchParams }: PageProps<"/companies/[id]/brsr">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading BRSR workbook…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
