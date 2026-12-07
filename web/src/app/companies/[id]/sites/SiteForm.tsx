"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import { HAZARDS } from "@/lib/schemas";
import { HAZARD_LABELS } from "@/lib/settingsForm";

import { addSite } from "./actions";

export function SiteForm({ companyId }: { companyId: number }) {
  const [state, action] = useActionState(addSite, null);
  const save = useSubmitKeepingValues(action);
  return (
    // A new key after each successful add clears the fields; after an error they keep what was typed.
    <form key={state?.ok ? state.message : "site-form"} onSubmit={save.onSubmit} className="space-y-4">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Site name">
        <Input name="name" required maxLength={200} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="City (optional)">
          <Input name="city" maxLength={100} />
        </Field>
        <Field label="State (optional)">
          <Input name="state" maxLength={80} />
        </Field>
      </div>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-gray-800">Climate hazards at this site</legend>
        <p className="text-xs text-gray-500">
          Each hazard adds the uplift entered for it in each scenario (Settings) to the physical-risk cost.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {HAZARDS.map((h) => (
            <label key={h} className="flex items-center gap-2 text-sm text-gray-800">
              <input type="checkbox" name="hazards" value={h} className="h-4 w-4 accent-emerald-700" />
              {HAZARD_LABELS[h]}
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton pending={save.pending} busy="Adding…">Add site</SubmitButton>
    </form>
  );
}
