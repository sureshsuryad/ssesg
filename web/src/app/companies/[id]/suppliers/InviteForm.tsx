"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, SubmitButton } from "@/components/ui";

import { inviteSupplier } from "./actions";

export function InviteForm({ companyId }: { companyId: number }) {
  const [state, action] = useActionState(inviteSupplier, null);
  // The link only exists after the action ran in the browser, so window is always defined here.
  const link = state?.portalPath ? `${window.location.origin}${state.portalPath}` : null;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="companyId" value={companyId} />
      <Field label="Supplier name">
        <Input name="name" required minLength={2} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          <Input name="category" defaultValue="goods" required />
        </Field>
        <Field label="Yearly spend (INR crore)">
          <Input name="spend_crore" type="number" min={0} step="any" defaultValue={0} required />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-800">
        <input type="checkbox" name="is_msme" className="h-4 w-4 accent-emerald-700" />
        Supplier is an MSME
      </label>
      <FormMessage state={state} />
      {link && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          <p className="font-medium">Send this link to the supplier. It is shown only once, so copy it now.</p>
          <p className="mt-2 break-all font-mono text-xs" data-testid="portal-link">
            {link}
          </p>
          <div className="mt-2 flex gap-3">
            <button
              type="button"
              className="text-emerald-800 underline"
              onClick={() => navigator.clipboard?.writeText(link)}
            >
              Copy link
            </button>
            <a href={state?.portalPath} target="_blank" rel="noreferrer" className="text-emerald-800 underline">
              Open
            </a>
          </div>
        </div>
      )}
      <SubmitButton busy="Inviting…">Invite supplier</SubmitButton>
    </form>
  );
}
