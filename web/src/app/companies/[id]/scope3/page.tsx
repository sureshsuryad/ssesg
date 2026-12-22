import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader, RoleHint } from "@/components/CompanyHeader";
import { MeterList } from "@/components/MeterList";
import { StatTile } from "@/components/StatTile";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, formatNumber, formatPct, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

import { EntryForm } from "./EntryForm";
import { EntryTable } from "./EntryTable";

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/scope3">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const requested = fySchema.safeParse((await searchParams).fy);
  const loaded = await fetchOr(async () => {
    const [years, structure, settings, me] = await Promise.all([
      api.years(ctx.id),
      api.scope3Categories(),
      api.settings(),
      api.me(),
    ]);
    const fy = requested.success ? requested.data : defaultYear(years);
    const [summary, entries] = await Promise.all([api.scope3(ctx.id, fy), api.scope3Entries(ctx.id, fy)]);
    return { years, structure, settings, me, fy, summary, entries };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, structure, settings, me, fy, summary, entries } = loaded.data;
  {
    const canEnter = can(ctx.access.role, "data_entry");
    const canApprove = can(ctx.access.role, "approver");
    const factors = Object.entries(settings.scope3_factors).sort(([, a], [, b]) => a.label.localeCompare(b.label));
    const categoryLabels = Object.fromEntries(structure.categories.map((c) => [c.category, c.label]));
    const estimate = summary.method_mix.find((m) => m.method === "spend");

    return (
      <>
        <CompanyHeader ctx={ctx} title="Scope 3 (value chain)" />
        <p className="mt-2 max-w-3xl text-sm text-gray-600">
          Emissions in your value chain, in the 15 GHG Protocol categories. Each line is measured with the supplier&apos;s
          own figure, a physical quantity, or money spent, using factors entered in Settings. Lines follow the same
          approval steps as other data.
        </p>
        <div className="mt-4">
          <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/scope3" />
        </div>

        {!summary.complete && (
          <div role="alert" className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="scope3-missing">
            Scope 3 is incomplete: no factor in Settings for{" "}
            {summary.missing_factors.map((m) => `"${m.factor_key}" (${m.entries} line${m.entries === 1 ? "" : "s"})`).join(", ")}.
            Those lines are left out of the total until the platform admin adds the factor in{" "}
            <Link href="/settings" className="font-medium underline">Settings</Link>.
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <StatTile
            label="Scope 3 total (all lines)"
            value={summary.entries ? formatNumber(summary.total_tco2e, 1) : "Not reported"}
            unit={summary.entries ? (summary.complete ? "tCO2e" : "tCO2e · incomplete") : undefined}
            testId="scope3-total"
          />
          {summary.method_mix.map((m) => (
            <StatTile
              key={m.method}
              label={`${m.label} (${m.quality.toLowerCase()})`}
              value={m.share_pct == null ? "—" : formatPct(m.share_pct)}
              unit={m.share_pct == null ? undefined : `${formatNumber(m.tco2e, 1)} tCO2e`}
              testId={`scope3-mix-${m.method}`}
            />
          ))}
        </div>
        {estimate?.share_pct != null && estimate.share_pct > 50 && (
          <p className="mt-2 text-sm text-amber-900">
            More than half of Scope 3 is a spend-based estimate. Ask your largest suppliers for their own figures to
            make it more accurate.
          </p>
        )}

        <div className="mt-6 grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="lg:col-span-2">
            <Card title="By category (share of Scope 3)">
              {summary.categories.length === 0 ? (
                <p className="text-sm text-gray-600">No calculated lines yet.</p>
              ) : (
                <MeterList
                  label="Scope 3 by category"
                  rows={summary.categories.map((c) => ({
                    name: `${c.category}. ${c.label}`,
                    value: c.share_pct,
                    display: `${formatNumber(c.tco2e, 1)} t · ${formatPct(c.share_pct)}`,
                  }))}
                />
              )}
              {summary.categories_not_reported.length > 0 && (
                <details className="mt-4 text-sm text-gray-600">
                  <summary className="cursor-pointer">
                    {summary.categories_not_reported.length} categories not reported (not the same as zero)
                  </summary>
                  <ul className="mt-2 list-inside list-disc">
                    {summary.categories_not_reported.map((c) => (
                      <li key={c.category}>
                        {c.category}. {c.label}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>
          </div>
          {canEnter ? (
            <Card title={`Add a line for ${fy}`}>
              <EntryForm companyId={ctx.id} fy={fy} structure={structure} factors={factors} />
              <p className="mt-4 text-xs text-gray-500">
                Supplier answers can be added from the{" "}
                <Link href={`/companies/${ctx.id}/suppliers`} className="underline">Suppliers</Link> page.
              </p>
            </Card>
          ) : (
            <RoleHint ctx={ctx} need="Adding Scope 3 lines needs the data entry role or higher." />
          )}
        </div>

        <h2 className="mt-8 mb-3 text-lg font-semibold text-gray-900">Lines for {fy}</h2>
        <EntryTable
          companyId={ctx.id}
          entries={entries}
          lines={summary.lines}
          categoryLabels={categoryLabels}
          me={me.email}
          canEnter={canEnter}
          canApprove={canApprove}
        />
        <p className="mt-3 text-xs text-gray-500">{summary.note}</p>
      </>
    );
  }
}

export default function Scope3Page({ params, searchParams }: PageProps<"/companies/[id]/scope3">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading Scope 3…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
