import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader, RoleHint } from "@/components/CompanyHeader";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { HAZARD_LABELS } from "@/lib/settingsForm";

import { SiteForm } from "./SiteForm";

async function Content({ params }: Pick<PageProps<"/companies/[id]/sites">, "params">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const loaded = await fetchOr(() => api.sites(ctx.id));
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const sites = loaded.data;
  const isAdmin = can(ctx.access.role, "admin");
  return (
    <>
      <CompanyHeader ctx={ctx} title="Sites" />
      <div className="mt-6 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title={`${sites.length} site${sites.length === 1 ? "" : "s"}`}>
          {sites.length === 0 ? (
            <p className="text-sm text-gray-600">
              No sites yet. Sites carry the climate hazards that scenario analysis uses for physical risk.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100" data-testid="site-list">
              {sites.map((s) => (
                <li key={s.id} className="py-3">
                  <p className="font-medium text-gray-900">{s.name}</p>
                  <p className="text-sm text-gray-600">
                    {[s.city, s.state].filter(Boolean).join(", ") || "Location not given"}
                  </p>
                  <p className="mt-1 text-sm text-gray-700">
                    Hazards: {s.hazards.length ? s.hazards.map((h) => HAZARD_LABELS[h]).join(", ") : "None"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Add a site">
          {isAdmin ? (
            <SiteForm companyId={ctx.id} />
          ) : (
            <RoleHint ctx={ctx} need="Only company admins can add sites." />
          )}
        </Card>
      </div>
    </>
  );
}

export default function SitesPage({ params }: PageProps<"/companies/[id]/sites">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading sites…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
