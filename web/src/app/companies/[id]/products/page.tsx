import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader } from "@/components/CompanyHeader";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { formatNumber, formatPct, selectableYears } from "@/lib/format";

import { MaterialForm, ProductForm } from "./ProductForms";

async function Content({ params }: Pick<PageProps<"/companies/[id]/products">, "params">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const loaded = await fetchOr(() => Promise.all([api.products(ctx.id), api.years(ctx.id)]));
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [{ products, factors }, years] = loaded.data;
  const canEdit = can(ctx.access.role, "data_entry");
  return (
    <>
      <CompanyHeader ctx={ctx} title="Product carbon footprints" />
      <p className="mt-2 max-w-3xl text-sm text-gray-600">
        Cradle-to-gate footprint per product: each material × its Scope 3 factor from Settings, plus the share of your
        own Scope 1+2 you allocate to the product, divided by units made. Useful for customer requests and CBAM
        preparation. Not a certified PCF (ISO 14067) until it is verified.
      </p>
      {factors.length === 0 && (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          No Scope 3 factors in Settings yet. The platform admin adds material factors there first.
        </p>
      )}
      <div className="mt-6 space-y-4">
        {products.map((p) => {
          const f = p.footprint;
          return (
            <Card key={p.id} title={`${p.name} · ${p.fy}`}>
              <p className="text-2xl font-semibold text-gray-900" data-testid={`pcf-${p.id}`}>
                {f.total_kgco2e_per_unit == null
                  ? "Incomplete"
                  : `${formatNumber(f.total_kgco2e_per_unit, 2)} kgCO2e per ${p.unit}`}
              </p>
              <p className="text-sm text-gray-600">
                Materials {formatNumber(f.materials_kgco2e_per_unit, 2)} kg · own operations{" "}
                {f.own_operations_kgco2e_per_unit == null ? "not available" : `${formatNumber(f.own_operations_kgco2e_per_unit, 2)} kg`}{" "}
                ({formatPct(p.allocation_pct)} of Scope 1+2 over {formatNumber(p.annual_output, 0)} units)
              </p>
              {f.missing.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-xs text-amber-900">
                  {f.missing.map((m) => (
                    <li key={m}>Missing: {m}</li>
                  ))}
                </ul>
              )}
              {f.lines.length > 0 && (
                <ul className="mt-3 divide-y divide-gray-100 text-sm">
                  {f.lines.map((l) => (
                    <li key={l.id} className="flex justify-between gap-2 py-1">
                      <span>
                        {l.description} · {formatNumber(l.quantity_per_unit, 3)} {l.factor_unit ?? ""}
                      </span>
                      <span className="tabular-nums">
                        {l.tco2e_per_unit == null ? "No factor" : `${formatNumber(l.tco2e_per_unit * 1000, 2)} kgCO2e`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-gray-500">{f.boundary}</p>
              {canEdit && factors.length > 0 && (
                <MaterialForm companyId={ctx.id} productId={p.id} factors={factors} productName={p.name} />
              )}
            </Card>
          );
        })}
        {canEdit && (
          <Card title="Add a product">
            <ProductForm companyId={ctx.id} years={selectableYears(years)} />
          </Card>
        )}
      </div>
    </>
  );
}

export default function ProductsPage({ params }: PageProps<"/companies/[id]/products">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
