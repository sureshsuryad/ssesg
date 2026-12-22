"use client";

import { useActionState } from "react";

import { FormMessage, Select, SubmitButton } from "@/components/ui";

import { attachEvidence } from "./actions";

export function AttachForm({
  companyId,
  valueId,
  label,
  documents,
}: {
  companyId: number;
  valueId: number;
  label: string;
  documents: { id: number; filename: string }[];
}) {
  const [state, action] = useActionState(attachEvidence, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="valueId" value={valueId} />
      <div className="flex gap-2">
        <Select name="documentId" aria-label={`Document for ${label}`} defaultValue="" className="mt-0 min-w-0">
          <option value="" disabled>
            Choose a document…
          </option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              #{d.id} {d.filename}
            </option>
          ))}
        </Select>
        <SubmitButton variant="secondary" busy="Attaching…" className="shrink-0">
          Attach
        </SubmitButton>
      </div>
      {state && !state.ok && <FormMessage state={state} />}
    </form>
  );
}
