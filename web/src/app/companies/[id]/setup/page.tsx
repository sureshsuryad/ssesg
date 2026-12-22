import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader, RoleHint } from "@/components/CompanyHeader";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { BOUNDARY_LABELS, PERIOD_LABELS, selectableYears } from "@/lib/format";

import { SetupForm } from "./SetupForm";

async function Content({ params }: Pick<PageProps<"/companies/[id]/setup">, "params">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const loaded = await fetchOr(() => Promise.all([api.profile(ctx.id), api.years(ctx.id)]));
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [profile, years] = loaded.data;
  const options = selectableYears(years);
  return (
    <>
      <CompanyHeader ctx={ctx} title="Company setup" />
      {!profile.setup_done && (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="setup-pending">
          Setup is not finished. It takes about two minutes and decides your menu and reporting year.
        </p>
      )}
      <div className="mt-6 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title="How you report">
          {can(ctx.access.role, "admin") ? (
            <SetupForm companyId={ctx.id} profile={profile} years={options} />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-gray-600">Country</dt>
                <dd>{profile.country}</dd>
                <dt className="text-gray-600">Currency</dt>
                <dd>{profile.currency}</dd>
                <dt className="text-gray-600">Reporting year</dt>
                <dd>{PERIOD_LABELS[profile.reporting_period]}</dd>
                <dt className="text-gray-600">Base year</dt>
                <dd>{profile.base_year ?? "Not chosen yet"}</dd>
                <dt className="text-gray-600">Boundary</dt>
                <dd>{BOUNDARY_LABELS[profile.boundary]}</dd>
              </dl>
              <div className="mt-4">
                <RoleHint ctx={ctx} need="Only company admins can change the setup." />
              </div>
            </>
          )}
        </Card>
        <Card title="Why this matters">
          <ul className="list-disc space-y-2 pl-5 text-sm text-gray-700">
            <li>
              <span className="font-medium">Reporting year</span>: Indian companies report April to March (SEBI
              BRSR). Elsewhere it is usually January to December.
            </li>
            <li>
              <span className="font-medium">Base year</span>: targets and progress are measured from it. Choose a
              year with complete, approved data.
            </li>
            <li>
              <span className="font-medium">Boundary</span>: the GHG Protocol asks you to pick one approach and use
              it every year.
            </li>
            <li>
              Sites and team members are set up on the <span className="font-medium">Sites</span> and{" "}
              <span className="font-medium">Team</span> pages.
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}

export default function SetupPage({ params }: PageProps<"/companies/[id]/setup">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading setup…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
