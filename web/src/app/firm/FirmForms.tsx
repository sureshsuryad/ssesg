"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import type { MyFirm } from "@/lib/schemas";

import { addClient, addFirmMember, createFirm, updateEngagement } from "./actions";

export function CreateFirmForm() {
  const [state, action] = useActionState(createFirm, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form onSubmit={save.onSubmit} className="space-y-3" aria-label="Start your firm">
      <Field label="Firm name">
        <Input name="name" required minLength={2} maxLength={200} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton pending={save.pending} busy="Creating…">
        Start my firm
      </SubmitButton>
    </form>
  );
}

function ServiceSelect({ services, defaultValue }: { services: MyFirm["services"]; defaultValue?: string }) {
  return (
    <Select name="service" defaultValue={defaultValue ?? "brsr"}>
      {Object.entries(services).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </Select>
  );
}

function LeadSelect({ team, defaultValue }: { team: MyFirm["team"]; defaultValue?: string }) {
  return (
    <Select name="lead_email" defaultValue={defaultValue ?? ""}>
      <option value="">No lead yet</option>
      {team.map((t) => (
        <option key={t.user_id} value={t.email}>
          {t.name}
        </option>
      ))}
    </Select>
  );
}

export function AddClientForm({ firm }: { firm: MyFirm }) {
  const [state, action] = useActionState(addClient, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form onSubmit={save.onSubmit} className="space-y-4" aria-label="Add a client">
      <input type="hidden" name="firmId" value={firm.firm!.id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Client company name">
          <Input name="name" required minLength={2} maxLength={200} />
        </Field>
        <Field label="Sector" hint="e.g. manufacturing, textiles, IT services">
          <Input name="sector" required minLength={2} maxLength={50} />
        </Field>
        <Field label="State (optional)">
          <Input name="state" maxLength={80} />
        </Field>
        <Field label="What you do for them">
          <ServiceSelect services={firm.services} />
        </Field>
        <Field label="Deadline (optional)" hint="e.g. the BRSR filing date agreed with the client">
          <Input name="deadline" type="date" />
        </Field>
        <Field label="Lead consultant">
          <LeadSelect team={firm.team} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-800">
        <input type="checkbox" name="listed" className="h-4 w-4 accent-emerald-700" />
        Listed on a stock exchange
      </label>
      <fieldset className="rounded-md border border-gray-200 p-3">
        <legend className="px-1 text-sm font-medium text-gray-800">Client contact (optional)</legend>
        <p className="mb-2 text-xs text-gray-500">
          The person at the client who enters data. If they have no account, give a first password and share it.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Contact email">
            <Input name="contact_email" type="email" maxLength={200} />
          </Field>
          <Field label="Contact name">
            <Input name="contact_name" maxLength={200} />
          </Field>
          <Field label="First password">
            <Input name="contact_password" type="password" minLength={8} maxLength={200} autoComplete="new-password" />
          </Field>
          <Field label="Their role">
            <Select name="contact_role" defaultValue="data_entry">
              <option value="data_entry">Data entry</option>
              <option value="approver">Approver</option>
              <option value="admin">Admin</option>
              <option value="viewer">Viewer</option>
            </Select>
          </Field>
        </div>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton pending={save.pending} busy="Adding…">
        Add client
      </SubmitButton>
    </form>
  );
}

export function AddConsultantForm({ firmId }: { firmId: number }) {
  const [state, action] = useActionState(addFirmMember, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form
      key={state?.ok ? state.message : "f"}
      onSubmit={save.onSubmit}
      className="grid gap-3 sm:grid-cols-2"
      aria-label="Add to your team"
    >
      <input type="hidden" name="firmId" value={firmId} />
      <Field label="Email">
        <Input name="email" type="email" required maxLength={200} />
      </Field>
      <Field label="Role" hint="Consultant: approver in every client. Partner: admin in every client.">
        <Select name="role" defaultValue="consultant">
          <option value="consultant">Consultant</option>
          <option value="partner">Partner</option>
        </Select>
      </Field>
      <Field label="Name (new accounts only)">
        <Input name="name" maxLength={200} />
      </Field>
      <Field label="First password (new accounts only)">
        <Input name="password" type="password" minLength={8} maxLength={200} autoComplete="new-password" />
      </Field>
      <div className="sm:col-span-2">
        <FormMessage state={state} />
        <SubmitButton pending={save.pending} busy="Adding…">
          Add to team
        </SubmitButton>
      </div>
    </form>
  );
}

export function EngagementForm({
  firm,
  companyId,
  name,
  service,
  deadline,
  leadEmail,
}: {
  firm: MyFirm;
  companyId: number;
  name: string;
  service: string;
  deadline: string | null;
  leadEmail?: string;
}) {
  const [state, action] = useActionState(updateEngagement, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form onSubmit={save.onSubmit} className="mt-2 grid gap-2 sm:grid-cols-4 sm:items-end" aria-label={`Engagement for ${name}`}>
      <input type="hidden" name="firmId" value={firm.firm!.id} />
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Service">
        <ServiceSelect services={firm.services} defaultValue={service} />
      </Field>
      <Field label="Deadline">
        <Input name="deadline" type="date" defaultValue={deadline ?? ""} />
      </Field>
      <Field label="Lead">
        <LeadSelect team={firm.team} defaultValue={leadEmail} />
      </Field>
      <SubmitButton pending={save.pending} busy="Saving…">
        Save
      </SubmitButton>
      <div className="sm:col-span-4">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
