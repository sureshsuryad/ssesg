"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import { LEVER_KEYS, PROJECT_STATUS } from "@/lib/schemas";

import { addCredit, addProject, saveTargetDetail } from "./actions";

export const PROJECT_STATUS_LABELS = {
  idea: "Idea",
  planned: "Planned",
  in_progress: "In progress",
  done: "Done",
  dropped: "Dropped",
} as const;

export function ProjectForm({ companyId, levers, years }: { companyId: number; levers: Record<string, string>; years: string[] }) {
  const [state, action] = useActionState(addProject, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form key={state?.ok ? state.message : "p"} onSubmit={save.onSubmit} className="space-y-3" aria-label="Add a reduction project">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Project name">
        <Input name="name" required maxLength={200} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Lever">
          <Select name="lever" defaultValue="energy_efficiency">
            {LEVER_KEYS.map((k) => (
              <option key={k} value={k}>
                {levers[k] ?? k}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Scope">
          <Select name="scope" defaultValue="2">
            <option value="1">Scope 1</option>
            <option value="2">Scope 2</option>
            <option value="3">Scope 3</option>
          </Select>
        </Field>
        <Field label="Status">
          <Select name="status" defaultValue="planned">
            {PROJECT_STATUS.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Expected cut (tCO2e per year)" hint="Your own engineering estimate">
          <Input name="expected" type="number" min={0} step="any" required />
        </Field>
        <Field label="Capex in INR (optional)">
          <Input name="capex" type="number" min={0} step="any" />
        </Field>
        <Field label="Yearly saving in INR (optional)">
          <Input name="saving" type="number" min={0} step="any" />
        </Field>
        <Field label="Life in years (optional)">
          <Input name="life" type="number" min={1} max={50} />
        </Field>
        <Field label="Start year (optional)">
          <Select name="start_fy" defaultValue="">
            <option value="">Not set</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select>
        </Field>
        <Field label="Owner (optional)">
          <Input name="owner" maxLength={200} />
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton busy="Adding…">Add project</SubmitButton>
    </form>
  );
}

export function CreditForm({ companyId, years }: { companyId: number; years: string[] }) {
  const [state, action] = useActionState(addCredit, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form key={state?.ok ? state.message : "c"} onSubmit={save.onSubmit} className="space-y-3" aria-label="Record carbon credits">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Registry" hint="For example Verra, Gold Standard, India CCTS">
          <Input name="registry" required maxLength={100} />
        </Field>
        <Field label="Project">
          <Input name="project_name" required maxLength={200} />
        </Field>
        <Field label="Serial numbers (optional)">
          <Input name="serial" maxLength={200} />
        </Field>
        <Field label="Type">
          <Select name="credit_type" defaultValue="avoidance">
            <option value="avoidance">Avoidance / reduction</option>
            <option value="removal">Removal</option>
          </Select>
        </Field>
        <Field label="Vintage (year)">
          <Input name="vintage" type="number" min={2000} max={2100} required />
        </Field>
        <Field label="Quantity (tCO2e)">
          <Input name="quantity" type="number" min={0} step="any" required />
        </Field>
        <Field label="Status">
          <Select name="status" defaultValue="retired">
            <option value="retired">Retired</option>
            <option value="held">Held</option>
          </Select>
        </Field>
        <Field label="Retired for year">
          <Select name="retired_fy" defaultValue={years[years.length - 1]}>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select>
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton busy="Saving…">Record credits</SubmitButton>
    </form>
  );
}

export function TargetDetailForm({
  companyId,
  targetId,
  detail,
}: {
  companyId: number;
  targetId: number;
  detail: { scope: string; kind: string; sbti_status: string };
}) {
  const [state, action] = useActionState(saveTargetDetail, null);
  return (
    <form action={action} className="mt-2 flex flex-wrap items-end gap-2 text-xs" aria-label="Target details">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="targetId" value={targetId} />
      <label>
        Covers{" "}
        <select name="scope" defaultValue={detail.scope} className="rounded border border-gray-300 px-1 py-1">
          <option value="s12">Scope 1+2</option>
          <option value="s3">Scope 3</option>
        </select>
      </label>
      <label>
        Type{" "}
        <select name="kind" defaultValue={detail.kind} className="rounded border border-gray-300 px-1 py-1">
          <option value="near_term">Near-term</option>
          <option value="long_term">Long-term</option>
          <option value="net_zero">Net zero</option>
        </select>
      </label>
      <label>
        SBTi{" "}
        <select name="sbti_status" defaultValue={detail.sbti_status} className="rounded border border-gray-300 px-1 py-1">
          <option value="none">Not submitted</option>
          <option value="committed">Committed</option>
          <option value="validated">Validated</option>
        </select>
      </label>
      <button type="submit" className="rounded bg-gray-100 px-2 py-1 hover:bg-gray-200">
        Save
      </button>
      {state && <span className={state.ok ? "text-emerald-800" : "text-red-700"}>{state.message}</span>}
    </form>
  );
}
