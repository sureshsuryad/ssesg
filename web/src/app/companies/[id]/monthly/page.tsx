import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { CompanyHeader, RoleHint } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

import { MonthlyWorkspace } from "./MonthlySheet";

async function Content({
  params,
  searchParams,
}: Pick<PageProps<"/companies/[id]/monthly">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const query = await searchParams;
  const requested = fySchema.safeParse(query.fy);
  const siteParam = Number(query.site);
  const loaded = await fetchOr(async () => {
    const [years, sites] = await Promise.all([api.years(ctx.id), api.sites(ctx.id)]);
    const fy = requested.success ? requested.data : defaultYear(years);
    const siteId = sites.some((s) => s.id === siteParam) ? siteParam : null;
    return { years, sites, fy, siteId, sheet: await api.monthly(ctx.id, fy, siteId) };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, sites, fy, siteId, sheet } = loaded.data;
  const canEdit = can(ctx.access.role, "data_entry");
  const base = `/companies/${ctx.id}/monthly?fy=${encodeURIComponent(fy)}`;
  const version = sheet.metrics.map((m) => m.months.map((x) => x.value ?? "").join(",") + (m.yearly?.status ?? "")).join("|");
  return (
    <>
      <CompanyHeader ctx={ctx} title="Monthly data" />
      <p className="mt-2 max-w-3xl text-sm text-gray-600">
        Type each month&apos;s bill as it arrives. When all 12 months are in, <strong>Add up to year</strong> saves the
        yearly total as a draft for approval. Months are never added up while one is missing.
      </p>
      <div className="mt-4">
        <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/monthly" />
      </div>
      <nav aria-label="Site" className="mt-3 flex flex-wrap gap-2 text-sm">
        {[{ id: null as number | null, name: "Whole company" }, ...sites].map((s) => (
          <Link
            key={s.id ?? 0}
            href={s.id ? `${base}&site=${s.id}` : base}
            aria-current={s.id === siteId ? "page" : undefined}
            className={`rounded-full px-3 py-1 ${s.id === siteId ? "bg-emerald-700 text-white" : "bg-gray-100 text-gray-700"}`}
          >
            {s.name}
          </Link>
        ))}
      </nav>
      {!canEdit && (
        <div className="mt-4">
          <RoleHint ctx={ctx} need="Entering data needs the data entry role or higher." />
        </div>
      )}
      <div className="mt-4">
        <MonthlyWorkspace version={`${fy}:${siteId}:${version}`} companyId={ctx.id} sheet={sheet} canEdit={canEdit} />
      </div>
    </>
  );
}

export default function MonthlyPage({ params, searchParams }: PageProps<"/companies/[id]/monthly">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading monthly data…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
