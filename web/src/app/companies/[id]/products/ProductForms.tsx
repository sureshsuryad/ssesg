"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import type { Products } from "@/lib/schemas";

import { addMaterial, addProduct } from "./actions";

export function ProductForm({ companyId, years }: { companyId: number; years: string[] }) {
  const [state, action] = useActionState(addProduct, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form key={state?.ok ? state.message : "p"} onSubmit={save.onSubmit} className="space-y-3" aria-label="Add a product">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Product name">
          <Input name="name" required maxLength={200} />
        </Field>
        <Field label="Declared unit" hint="What one footprint is for, e.g. one pump, one tonne of yarn">
          <Input name="unit" required maxLength={40} />
        </Field>
        <Field label="Year">
          <Select name="fy" defaultValue={years[years.length - 1]}>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select>
        </Field>
        <Field label="Units made in the year">
          <Input name="annual_output" type="number" min={0} step="any" required />
        </Field>
        <Field label="Share of your Scope 1+2 for this product (%)" hint="Your own allocation, e.g. by energy or machine hours">
          <Input name="allocation_pct" type="number" min={0} max={100} step="any" required />
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton busy="Adding…">Add product</SubmitButton>
    </form>
  );
}

export function MaterialForm({
  companyId,
  productId,
  factors,
  productName,
}: {
  companyId: number;
  productId: number;
  factors: Products["factors"];
  productName: string;
}) {
  const [state, action] = useActionState(addMaterial, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form
      key={state?.ok ? state.message : "m"}
      onSubmit={save.onSubmit}
      className="mt-3 grid gap-2 sm:grid-cols-4 sm:items-end"
      aria-label={`Add a material to ${productName}`}
    >
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="productId" value={productId} />
      <Field label="Material or input">
        <Input name="description" required maxLength={200} />
      </Field>
      <Field label="Factor (from Settings)">
        <Select name="factor_key" required defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {factors.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label} (per {f.unit})
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Quantity per unit" hint="In the factor's unit">
        <Input name="quantity_per_unit" type="number" min={0} step="any" required />
      </Field>
      <SubmitButton busy="Adding…">Add material</SubmitButton>
      <div className="sm:col-span-4">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
