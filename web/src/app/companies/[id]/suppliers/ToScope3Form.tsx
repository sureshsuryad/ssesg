"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/ui";

import { addSupplierToScope3 } from "./actions";

const small = "rounded-md border border-gray-300 bg-white px-2 py-1 text-xs";

export function ToScope3Form({
  companyId,
  supplierId,
  supplierName,
  years,
  defaultFy,
  categories,
}: {
  companyId: number;
  supplierId: number;
  supplierName: string;
  years: string[];
  defaultFy: string;
  categories: { category: number; label: string }[];
}) {
  const [state, action] = useActionState(addSupplierToScope3, null);
  if (state?.ok) return <p role="status" className="text-xs text-emerald-800">{state.message}</p>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="supplierId" value={supplierId} />
      <select name="fy" aria-label={`Year for ${supplierName}`} className={small} defaultValue={defaultFy}>
        {years.map((y) => (
          <option key={y}>{y}</option>
        ))}
      </select>
      <select name="category" aria-label={`Scope 3 category for ${supplierName}`} className={small} defaultValue="1">
        {categories.map((c) => (
          <option key={c.category} value={c.category}>
            {c.category}. {c.label}
          </option>
        ))}
      </select>
      <SubmitButton busy="Adding…" className="px-2 py-1 text-xs">
        Add to Scope 3
      </SubmitButton>
      {state && !state.ok && (
        <p role="alert" className="w-full text-xs text-red-700">
          {state.message}
        </p>
      )}
    </form>
  );
}
