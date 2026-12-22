"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import { BOUNDARY_LABELS, MODULE_HELP, PERIOD_LABELS } from "@/lib/format";
import { MODULE_KEYS, type Profile } from "@/lib/schemas";

import { saveProfile } from "./actions";

export function SetupForm({ companyId, profile, years }: { companyId: number; profile: Profile; years: string[] }) {
  const [state, action] = useActionState(saveProfile, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form onSubmit={save.onSubmit} className="space-y-5" aria-label="Company setup">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Country" hint="2-letter code, for example IN, GB, US, AE">
          <Input name="country" defaultValue={profile.country} required maxLength={2} />
        </Field>
        <Field label="Currency" hint="3-letter code, for example INR, GBP, USD">
          <Input name="currency" defaultValue={profile.currency} required maxLength={3} />
        </Field>
        <Field label="Reporting year">
          <Select name="reporting_period" defaultValue={profile.reporting_period}>
            {Object.entries(PERIOD_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Base year (optional)" hint="The year you compare progress and targets against">
          <Select name="base_year" defaultValue={profile.base_year ?? ""}>
            <option value="">Not chosen yet</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Organisational boundary" hint="GHG Protocol: which sites and companies count as yours">
        <Select name="boundary" defaultValue={profile.boundary}>
          {Object.entries(BOUNDARY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Field>
      <label className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm">
        <input type="checkbox" name="simple" defaultChecked={profile.simple} className="mt-1" />
        <span>
          <span className="font-medium text-gray-900">Simple mode</span>
          <span className="block text-xs text-gray-600">
            The menu shows only Collect, Review and Report: what you need for a first BRSR. Untick it to see
            Insights (Scope 3, materiality, product footprints) and Act (targets, projects, scenarios). No data is
            deleted either way.
          </span>
        </span>
      </label>
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-gray-800">Modules you use</legend>
        <p className="text-xs text-gray-600">Switched-off modules are hidden from the menu. No data is deleted.</p>
        <div className="mt-2 space-y-2">
          {MODULE_KEYS.map((m) => (
            <label key={m} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="modules"
                value={m}
                defaultChecked={profile.modules.includes(m)}
                className="mt-1"
              />
              <span>
                <span className="font-medium text-gray-900">{profile.available_modules?.[m] ?? m}</span>
                <span className="block text-xs text-gray-600">{MODULE_HELP[m]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton busy="Saving…">Save setup</SubmitButton>
    </form>
  );
}
