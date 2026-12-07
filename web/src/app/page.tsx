import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { ApiError, api } from "@/lib/api";

async function CompanyList() {
  let companies;
  try {
    companies = await api.companies();
  } catch (e) {
    if (e instanceof ApiError) return <ApiProblem message={e.message} />;
    throw e;
  }
  if (companies.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-gray-300 p-6 text-gray-600">
        No companies yet. Load the demo company with{" "}
        <code className="rounded bg-gray-100 px-1">python -m scripts.seed_demo</code>.
      </p>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {companies.map((c) => (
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
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  return (
    <>
      <h1 className="text-2xl font-semibold text-gray-900">Companies</h1>
      <p className="mt-1 mb-6 text-gray-600">
        Choose a company to see its ESG score, emissions and gaps.
      </p>
      <Suspense fallback={<p className="text-gray-500">Loading companies… The demo server can take up to a minute to wake up.</p>}>
        <CompanyList />
      </Suspense>
    </>
  );
}
