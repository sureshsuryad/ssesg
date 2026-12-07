import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader, SignInHint } from "@/components/CompanyHeader";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";

import { ApprovalQueue, type Row } from "./ApprovalQueue";

const UNIT: Record<string, string> = { litre: "litres", tonne: "tonnes", count: "", bool: "", hours: "hours" };

async function Content({ params }: Pick<PageProps<"/companies/[id]/approvals">, "params">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const loaded = await fetchOr(() =>
    Promise.all([api.values(ctx.id), api.metrics(), ctx.access.role ? api.me() : Promise.resolve(null)]),
  );
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [values, metrics, me] = loaded.data;
  {
    const labels = new Map(metrics.map((m) => [m.code, m.label]));
    const rows: Row[] = values
      .map((v) => ({ ...v, label: labels.get(v.metric_code) ?? v.metric_code, unitLabel: UNIT[v.unit] ?? v.unit }))
      .sort((a, b) => b.fy.localeCompare(a.fy) || a.label.localeCompare(b.label));
    const pending = rows.filter((r) => r.status === "submitted");
    const approved = rows.filter((r) => r.status === "approved");
    const counts = {
      draft: rows.filter((r) => r.status === "draft").length,
      rejected: rows.filter((r) => r.status === "rejected").length,
    };
    const canApprove = can(ctx.access.role, "approver");

    return (
      <>
        <CompanyHeader ctx={ctx} title="Approvals" />
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Four-eyes rule: a value entered by one person must be approved by a different person with the approver
          role. Approved values are locked and feed the reports when you choose &ldquo;approved data only&rdquo;.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[
            ["Waiting for approval", pending.length],
            ["Approved", approved.length],
            ["Drafts not yet sent", counts.draft],
            ["Rejected, to fix", counts.rejected],
          ].map(([label, n]) => (
            <div key={label} className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-600">{label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900" data-testid={`count-${label}`}>
                {n}
              </p>
            </div>
          ))}
        </div>

        {!canApprove && (
          <div className="mt-4">
            <SignInHint ctx={ctx} need="Approving needs the approver or admin role." />
          </div>
        )}

        <section className="mt-6" aria-label="Waiting for approval">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">Waiting for approval</h2>
          {canApprove ? (
            <ApprovalQueue companyId={ctx.id} rows={pending} me={me?.email ?? null} mode="pending" />
          ) : pending.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
              Nothing is waiting. Values appear here once someone submits them from Data entry.
            </p>
          ) : (
            <ReadOnlyList rows={pending} />
          )}
        </section>

        {canApprove && approved.length > 0 && (
          <Card title="Unlock approved values" className="mt-8">
            <details>
              <summary className="cursor-pointer text-sm text-emerald-700">
                Show {approved.length} approved values
              </summary>
              <p className="mt-2 mb-3 text-sm text-gray-600">
                Rejecting an approved value unlocks it so it can be corrected and approved again. The change is
                recorded in the audit trail.
              </p>
              <ApprovalQueue companyId={ctx.id} rows={approved} me={me?.email ?? null} mode="approved" />
            </details>
          </Card>
        )}
      </>
    );
  }
}

function ReadOnlyList({ rows }: { rows: Row[] }) {
  return (
    <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap justify-between gap-2 p-3">
          <span>
            {r.fy} · {r.label}
          </span>
          <span className="text-gray-600">entered by {r.updated_by}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ApprovalsPage({ params }: PageProps<"/companies/[id]/approvals">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading approvals…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
