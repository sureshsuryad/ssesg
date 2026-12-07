"use client";

import { useActionState } from "react";

import { createCompany } from "@/app/companies/actions";
import { Field, FormMessage, Input, SubmitButton, useSubmitKeepingValues } from "@/components/ui";

export function NewCompanyForm({ sectors }: { sectors: string[] }) {
  const [state, action] = useActionState(createCompany, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form onSubmit={save.onSubmit} className="space-y-4">
      <Field label="Company name">
        <Input name="name" required minLength={2} maxLength={200} />
      </Field>
      <Field
        label="Sector"
        hint={
          sectors.length > 0
            ? `Sectors with score settings: ${sectors.join(", ")}. The score uses that sector's weights and benchmarks.`
            : "No sector has score settings yet. You can still add the company; the score appears once the platform admin sets up this sector in Settings."
        }
      >
        <Input name="sector" required minLength={2} maxLength={50} list="sector-options" autoComplete="off" />
        <datalist id="sector-options">
          {sectors.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Field>
      <Field label="State (optional)">
        <Input name="state" maxLength={80} />
      </Field>
      <Field label="CIN (optional)" hint="Corporate Identification Number, 21 characters.">
        <Input name="cin" maxLength={30} />
      </Field>
      <label className="flex items-center gap-2 text-sm text-gray-800">
        <input type="checkbox" name="listed" className="h-4 w-4 accent-emerald-700" />
        Listed on a stock exchange
      </label>
      <FormMessage state={state} />
      <SubmitButton pending={save.pending} busy="Creating…">Create company</SubmitButton>
    </form>
  );
}
