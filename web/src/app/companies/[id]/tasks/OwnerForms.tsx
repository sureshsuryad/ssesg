"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import type { Member, Metric, Site } from "@/lib/schemas";
import { MONTHLY_UNITS } from "@/lib/schemas";

import { assignOwner, removeOwner } from "./actions";

export function OwnerForm({
  companyId,
  metrics,
  sites,
  members,
}: {
  companyId: number;
  metrics: Metric[];
  sites: Site[];
  members: Member[];
}) {
  const [state, action] = useActionState(assignOwner, null);
  const save = useSubmitKeepingValues(action);
  const writers = members.filter((m) => m.role === "data_entry" || m.role === "approver" || m.role === "admin");
  return (
    <form onSubmit={save.onSubmit} className="space-y-4" aria-label="Assign a data owner">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Metric" hint="Energy, fuel, water, waste and money can be monthly; the rest are yearly">
        <Select name="metric_code" required defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          {metrics.map((m) => (
            <option key={m.code} value={m.code}>
              {m.label} ({m.unit}){(MONTHLY_UNITS as readonly string[]).includes(m.unit) ? "" : " · yearly"}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Site">
          <Select name="site_id" defaultValue="">
            <option value="">Whole company</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Owner" hint="Team members who can enter data">
          <Select name="email" required defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {writers.map((m) => (
              <option key={m.user_id} value={m.email}>
                {m.name} ({m.email})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="How often">
          <Select name="frequency" defaultValue="monthly">
            <option value="monthly">Every month</option>
            <option value="yearly">Once a year</option>
          </Select>
        </Field>
        <Field label="Due (days after the period ends)">
          <Input name="due_days" type="number" min={0} max={120} defaultValue={15} required />
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton busy="Saving…">Assign owner</SubmitButton>
    </form>
  );
}

export function RemoveOwner({ companyId, ownerId, label }: { companyId: number; ownerId: number; label: string }) {
  const [state, action] = useActionState(removeOwner, null);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="ownerId" value={ownerId} />
      <button type="submit" className="text-xs text-red-700 underline" aria-label={`Remove owner of ${label}`}>
        Remove
      </button>
      {state && !state.ok && <span className="ml-2 text-xs text-red-700">{state.message}</span>}
    </form>
  );
}
