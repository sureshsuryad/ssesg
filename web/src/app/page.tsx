import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { SetupBanner } from "@/components/SetupBanner";
import { api } from "@/lib/api";
import { fetchOr } from "@/lib/companyContext";
import { ROLE_LABELS } from "@/lib/format";
import type { Company, Role } from "@/lib/schemas";
import { getToken } from "@/lib/session";

function Welcome() {
  return (
    <section className="rounded-lg border border-emerald-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">Measure, improve and report your ESG performance</h2>
      <p className="mt-2 max-w-3xl text-gray-600">
        Enter your data once and get Scope 1 and 2 emissions, an ESG score out of 100, BRSR, GRI and TCFD reports,
        and climate scenario costs. Every number goes through a two-person approval and a tamper-evident audit
        trail.
      </p>
      <p className="mt-2 max-w-3xl text-gray-600">
        There is no sample data. Every reference value (emission factors, score benchmarks, scenario inputs) is
        entered with its source in Settings, and the app tells you when something is missing instead of guessing.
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
  );
}

async function CompanyList() {
  if (!(await getToken())) return <Welcome />;
  const result = await fetchOr(() => Promise.all([api.companies(), api.me(), api.setupStatus()]));
  if ("problem" in result) return <ApiProblem message={result.problem} />;
  const [companies, me, status] = result.data;
  const roles = new Map<number, Role>(me.companies.map((c) => [c.id, c.role]));

  return (
    <>
      <SetupBanner status={status} isAdmin={me.is_admin} />
      <p className="mb-4 rounded-lg border border-emerald-200 bg-white p-3 text-sm text-gray-700">
        ESG consultant with several clients?{" "}
        <Link href="/firm" className="font-medium text-emerald-700 hover:underline">
          Open the client board
        </Link>{" "}
        to run every client from one place.
      </p>
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-gray-900">
            {me.is_admin ? "All companies" : "Your companies"}
          </h2>
          <Link
            href="/companies/new"
            className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
          >
            Add company
          </Link>
        </div>
        {companies.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
            You have no companies yet. Add your company to start entering data, or ask your company admin to add
            you on their Team page.
          </p>
        ) : (
          <CompanyCards companies={companies} roles={roles} />
        )}
      </section>
    </>
  );
}

function CompanyCards({ companies, roles }: { companies: Company[]; roles: Map<number, Role> }) {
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
