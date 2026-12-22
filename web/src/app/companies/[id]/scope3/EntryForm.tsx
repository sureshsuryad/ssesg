"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import type { Scope3Categories, Scope3Factor, Scope3Method } from "@/lib/schemas";

import { addEntry } from "./actions";

const QUANTITY_LABEL: Record<Scope3Method, string> = {
  supplier: "Supplier's figure (tCO2e)",
  activity: "Quantity",
  spend: "Amount spent (INR)",
};

export function EntryForm({
  companyId,
  fy,
  structure,
  factors,
}: {
  companyId: number;
  fy: string;
  structure: Scope3Categories;
  factors: [string, Scope3Factor][];
}) {
  const [state, action] = useActionState(addEntry, null);
  const save = useSubmitKeepingValues(action);
  const [method, setMethod] = useState<Scope3Method>("activity");
  const [category, setCategory] = useState<string>("");
  const [factorKey, setFactorKey] = useState<string>("");
  const usable = factors.filter(([, f]) => f.method === method);
  const factor = factors.find(([k]) => k === factorKey)?.[1];
  const unit = method === "activity" && factor?.method === "activity" ? factor.unit : null;
  const examples = structure.categories.find((c) => String(c.category) === category)?.examples;

  return (
    <form key={state?.ok ? state.message : "s3-entry"} onSubmit={save.onSubmit} className="space-y-4" data-testid="scope3-entry-form">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="fy" value={fy} />
      <Field label="Category" hint={examples}>
        <Select name="category" required value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Choose…</option>
          {structure.categories.map((c) => (
            <option key={c.category} value={c.category}>
              {c.category}. {c.label}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-gray-800">How is it measured?</legend>
        <div className="mt-2 space-y-2">
          {structure.methods.map((m) => (
            <label key={m.method} className="flex items-start gap-2 text-sm text-gray-800">
              <input
                type="radio"
                name="method"
                value={m.method}
                checked={method === m.method}
                onChange={() => {
                  setMethod(m.method);
                  setFactorKey("");
                }}
                className="mt-0.5 h-4 w-4 accent-emerald-700"
              />
              <span>
                <span className="font-medium">{m.label}</span>{" "}
                <span className="text-xs text-gray-500">({m.quality})</span>
                <span className="block text-xs text-gray-500">{m.help}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {method !== "supplier" &&
        (usable.length === 0 ? (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="scope3-no-factor">
            No {method === "spend" ? "spend-based" : "activity-based"} factor in Settings yet. The platform admin adds
            them under <Link href="/settings" className="font-medium underline">Settings → Scope 3 factors</Link>.
          </p>
        ) : (
          <Field
            label="Factor from Settings"
            hint={factor ? `${factor.value} kg CO2e per ${factor.unit} · ${factor.source}, ${factor.year}` : undefined}
          >
            <Select name="factor_key" required value={factorKey} onChange={(e) => setFactorKey(e.target.value)}>
              <option value="">Choose…</option>
              {usable.map(([k, f]) => (
                <option key={k} value={k}>
                  {f.label} (per {f.unit})
                </option>
              ))}
            </Select>
          </Field>
        ))}
      <Field label="Description" hint="What this line covers, e.g. Inbound coil transport, Pune–Chakan">
        <Input name="description" required maxLength={300} />
      </Field>
      <Field label={unit ? `${QUANTITY_LABEL.activity} (${unit})` : QUANTITY_LABEL[method]}>
        <Input name="quantity" required inputMode="decimal" />
      </Field>
      <Field label="Note or evidence reference (optional)">
        <Input name="note" maxLength={2000} placeholder="e.g. Invoice numbers, transporter report" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton pending={save.pending} busy="Adding…">
        Add as draft
      </SubmitButton>
    </form>
  );
}
