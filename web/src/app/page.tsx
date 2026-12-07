import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { ApiError, api } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/format";
import type { Role } from "@/lib/schemas";
import { getToken } from "@/lib/session";

async function CompanyList() {
  const signedIn = Boolean(await getToken());
  let companies;
  let roles = new Map<number, Role>();
  try {
    companies = await api.companies();
    if (signedIn) roles = new Map((await api.me()).companies.map((c) => [c.id, c.role]));
  } catch (e) {
    if (e instanceof ApiError) return <ApiProblem message={e.message} />;
    throw e;
  }
  const own = companies.filter((c) => !c.is_demo);
  const demos = companies.filter((c) => c.is_demo);

  return (
    <>
      {signedIn ? (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-gray-900">Your companies</h2>
            <Link
              href="/companies/new"
              className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Add company
            </Link>
          </div>
          {own.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
              You have no companies yet. Add your company to start entering data, or explore the demo company
              below.
            </p>
          ) : (
            <CompanyCards companies={own} roles={roles} />
          )}
        </section>
      ) : (
        <section className="rounded-lg border border-emerald-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-gray-900">Measure, improve and report your ESG performance</h2>
          <p className="mt-2 max-w-3xl text-gray-600">
            Enter your data once and get an ESG score out of 100, Scope 1 and 2 emissions, BRSR, GRI and TCFD
            reports, and climate scenario costs to 2050. Every number goes through a two-person approval and a
            tamper-evident audit trail.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Create an account
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
            >
              Sign in
            </Link>
          </div>
        </section>
      )}

      {demos.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold text-gray-900">Demo company</h2>
          <p className="mt-1 text-sm text-gray-600">
            Sample data that anyone can look at. Sign in with a demo account to try data entry and approvals.
          </p>
          <CompanyCards companies={demos} roles={roles} />
        </section>
      )}
    </>
  );
}

function CompanyCards({
  companies,
  roles,
}: {
  companies: Awaited<ReturnType<typeof api.companies>>;
  roles: Map<number, Role>;
}) {
  return (
    <ul className="mt-4 grid gap-4 sm:grid-cols-2">
      {companies.map((c) => {
        const role = roles.get(c.id);
        return (
          <li key={c.id}>
            <Link
              href={`/companies/${c.id}`}
              className="block rounded-lg border border-gray-200 bg-white p-5 hover:border-emerald-600"
            >
              <p className="font-medium text-gray-900">{c.name}</p>
              <p className="mt-1 text-sm capitalize text-gray-600">
                {c.sector}
                {c.state && ` · ${c.state}`}
                {c.listed && " · Listed"}
              </p>
              {role && (
                <p className="mt-2 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                  Your role: {ROLE_LABELS[role]}
                </p>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function Home() {
  return (
    <>
      <h1 className="sr-only">ESG Compass</h1>
      <Suspense
        fallback={<p className="text-gray-500">Loading… The server can take up to a minute to wake up.</p>}
      >
        <CompanyList />
      </Suspense>
    </>
  );
}
