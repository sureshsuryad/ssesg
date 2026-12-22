import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader, RoleHint } from "@/components/CompanyHeader";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { formatInrCrore, formatNumber, formatPct, defaultYear, selectableYears } from "@/lib/format";

import { InviteForm } from "./InviteForm";
import { ToScope3Form } from "./ToScope3Form";

const RISK_STYLE = {
  low: "bg-emerald-50 text-emerald-800",
  medium: "bg-amber-50 text-amber-900",
  high: "bg-red-50 text-red-800",
  unknown: "bg-gray-100 text-gray-700",
} as const;

async function Content({ params }: Pick<PageProps<"/companies/[id]/suppliers">, "params">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const loaded = await fetchOr(() =>
    Promise.all([api.suppliers(ctx.id), api.supplierSummary(ctx.id), api.years(ctx.id), api.scope3Categories()]),
  );
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [suppliers, summary, years, structure] = loaded.data;
  const scope3Years = selectableYears(years).slice().reverse();
  const canInvite = can(ctx.access.role, "data_entry");
  {
    return (
      <>
        <CompanyHeader ctx={ctx} title="Suppliers (value chain)" />
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          BRSR Core asks about your value chain. Invite suppliers with a private link; they answer a short
          questionnaire without an account.
        </p>
        {summary.suppliers > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            {[
              ["Response rate", formatPct(summary.response_rate_pct)],
              ["MSME share of spend", formatPct(summary.msme_spend_share_pct)],
              ["Reported supplier emissions", `${formatNumber(summary.reported_supplier_emissions_tco2e)} tCO2e`],
              ["Spend with high-risk suppliers", formatPct(summary.spend_share_high_risk_pct)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-600">{label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-gray-900">{value}</p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-6 grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="lg:col-span-2">
            {suppliers.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
                No suppliers invited yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                <table className="w-full min-w-[36rem] text-left text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600 uppercase">
                    <tr>
                      <th className="p-3">Supplier</th>
                      <th className="p-3 text-right">Yearly spend</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {suppliers.map((s) => (
                      <tr key={s.id}>
                        <td className="p-3">
                          {s.name}
                          <span className="block text-xs text-gray-500">
                            {s.category}
                            {s.is_msme && " · MSME"}
                          </span>
                        </td>
                        <td className="p-3 text-right tabular-nums">{formatInrCrore(s.annual_spend_inr)}</td>
                        <td className="p-3">
                          {s.status === "responded" ? "Answered" : "Invited, waiting"}
                          {typeof s.responses.allocated_tco2e === "number" && (
                            <span className="block text-xs text-gray-500">
                              {formatNumber(s.responses.allocated_tco2e, 2)} tCO2e supplied to you
                            </span>
                          )}
                          {canInvite && typeof s.responses.allocated_tco2e === "number" && (
                            <div className="mt-1">
                              <ToScope3Form
                                companyId={ctx.id}
                                supplierId={s.id}
                                supplierName={s.name}
                                years={scope3Years}
                                defaultFy={defaultYear(years)}
                                categories={structure.categories}
                              />
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${RISK_STYLE[s.risk]}`}>
                            {s.risk}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {canInvite ? (
            <Card title="Invite a supplier">
              <InviteForm companyId={ctx.id} />
            </Card>
          ) : (
            <RoleHint ctx={ctx} need="Inviting suppliers needs the data entry role or higher." />
          )}
        </div>
      </>
    );
  }
}

export default function SuppliersPage({ params }: PageProps<"/companies/[id]/suppliers">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading suppliers…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
