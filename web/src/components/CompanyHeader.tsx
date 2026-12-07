import type { ReactNode } from "react";

import { ROLE_LABELS } from "@/lib/format";
import type { CompanyContext } from "@/lib/companyContext";

/** Page title with the company name, the visitor's role and an optional right-hand slot. */
export function CompanyHeader({ ctx, title, children }: { ctx: CompanyContext; title: string; children?: ReactNode }) {
  const { company, access } = ctx;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm text-gray-600">
          {company.name}
          {access.role && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">{ROLE_LABELS[access.role]}</span>}
          {company.is_demo && !access.role && (
            <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">Demo · view only</span>
          )}
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-gray-900">{title}</h1>
      </div>
      {children}
    </div>
  );
}

/** Shown where a visitor could act if they signed in. */
export function SignInHint({ ctx, need }: { ctx: CompanyContext; need: string }) {
  if (ctx.access.role) {
    return (
      <p className="rounded-md bg-gray-100 p-3 text-sm text-gray-700">
        Your role here is {ROLE_LABELS[ctx.access.role]}. {need}
      </p>
    );
  }
  return (
    <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-950">
      You are viewing this company without signing in.{" "}
      <a href="/login" className="font-medium underline">
        Sign in
      </a>{" "}
      {ctx.company.is_demo ? "with a demo account " : ""}to make changes. {need}
    </p>
  );
}
