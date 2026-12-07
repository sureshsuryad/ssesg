import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { ApiError, NotFoundError, api } from "@/lib/api";

import { PortalForm } from "./PortalForm";

async function Content({ params }: Pick<PageProps<"/supplier/[token]">, "params">) {
  const { token } = await params;
  let portal;
  try {
    portal = await api.portal(token);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    if (e instanceof ApiError) return <ApiProblem message={e.message} />;
    throw e;
  }
  return (
    <>
      <h1 className="text-2xl font-semibold text-gray-900">Supplier sustainability questionnaire</h1>
      <p className="mt-2 text-gray-600">
        <strong>{portal.requested_by}</strong> asks {portal.supplier} for a few figures for its BRSR value-chain
        disclosure. It takes about two minutes. No account is needed.
      </p>
      {portal.status === "responded" && (
        <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
          You have already answered. Sending again replaces your earlier answers.
        </p>
      )}
      <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
        <PortalForm token={token} />
      </div>
    </>
  );
}

export default function SupplierPortalPage({ params }: PageProps<"/supplier/[token]">) {
  return (
    <div className="mx-auto max-w-xl">
      <Suspense fallback={<p className="text-gray-500">Loading questionnaire…</p>}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}
