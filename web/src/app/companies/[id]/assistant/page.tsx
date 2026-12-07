import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, selectableYears } from "@/lib/format";
import { fySchema } from "@/lib/schemas";

import { Assistant } from "./Assistant";

async function Content({
  params,
  searchParams,
}: Pick<PageProps<"/companies/[id]/assistant">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const loaded = await fetchOr(() => Promise.all([api.years(ctx.id), api.aiStatus(ctx.id), api.metrics()]));
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [years, status, metrics] = loaded.data;
  {
    const requested = fySchema.safeParse((await searchParams).fy);
    const fy = requested.success ? requested.data : defaultYear(years);
    return (
      <>
        <CompanyHeader ctx={ctx} title="AI assistant">
          <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/assistant" />
        </CompanyHeader>
        <div className="mt-6">
          <Assistant
            key={fy}
            companyId={ctx.id}
            fy={fy}
            mode={status.mode}
            sections={status.draft_sections}
            metrics={metrics}
            canEnter={can(ctx.access.role, "data_entry")}
          />
        </div>
      </>
    );
  }
}

export default function AssistantPage({ params, searchParams }: PageProps<"/companies/[id]/assistant">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading assistant…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
