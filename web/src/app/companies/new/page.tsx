import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { api } from "@/lib/api";
import { fetchOr } from "@/lib/companyContext";
import { getToken } from "@/lib/session";

import { NewCompanyForm } from "./NewCompanyForm";

async function Gate() {
  if (!(await getToken())) redirect("/login?next=/companies/new");
  const settings = await fetchOr(() => api.settings());
  if ("problem" in settings) return <ApiProblem message={settings.problem} />;
  return <NewCompanyForm sectors={Object.keys(settings.data.sectors).sort()} />;
}

export default function NewCompanyPage() {
  return (
    <div className="mx-auto max-w-lg">
      <Link href="/" className="text-sm text-emerald-700 hover:underline">
        ← All companies
      </Link>
      <h1 className="mt-3 text-2xl font-semibold text-gray-900">Add your company</h1>
      <p className="mt-1 text-gray-600">You become its admin. Next you can enter data and invite colleagues.</p>
      <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
        <Suspense fallback={null}>
          <Gate />
        </Suspense>
      </div>
    </div>
  );
}
