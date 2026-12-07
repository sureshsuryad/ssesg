import type { ReactNode } from "react";

import { ROLE_LABELS } from "@/lib/format";
import type { CompanyContext } from "@/lib/companyContext";

/** Page title with the company name, the person's role and an optional right-hand slot. */
export function CompanyHeader({ ctx, title, children }: { ctx: CompanyContext; title: string; children?: ReactNode }) {
  const { company, access } = ctx;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm text-gray-600">
          {company.name}
          {access.role && (
            <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
              {ROLE_LABELS[access.role]}
            </span>
          )}
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-gray-900">{title}</h1>
      </div>
      {children}
    </div>
  );
}

/** Shown where the person's role is too low to act. */
export function RoleHint({ ctx, need }: { ctx: CompanyContext; need: string }) {
  return (
    <p className="rounded-md bg-gray-100 p-3 text-sm text-gray-700">
      {ctx.access.role ? `Your role here is ${ROLE_LABELS[ctx.access.role]}. ` : ""}
      {need}
    </p>
  );
}
