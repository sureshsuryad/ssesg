"use client";

import { useActionState } from "react";

import { createCompany } from "@/app/companies/actions";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui";

export function NewCompanyForm() {
  const [state, action] = useActionState(createCompany, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="Company name">
        <Input name="name" required minLength={2} maxLength={200} />
      </Field>
      <Field label="Sector" hint="Sets how much Environment, Social and Governance count in the overall score.">
        <Select name="sector" defaultValue="manufacturing">
          <option value="manufacturing">Manufacturing (E 45%, S 30%, G 25%)</option>
          <option value="services">Services (E 25%, S 40%, G 35%)</option>
          <option value="default">Other</option>
        </Select>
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
      <SubmitButton busy="Creating…">Create company</SubmitButton>
    </form>
  );
}
