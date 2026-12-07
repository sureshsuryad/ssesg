"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui";
import { SUPPLIER_QUESTIONS } from "@/lib/supplierQuestions";

import { answerPortal } from "./actions";

export function PortalForm({ token }: { token: string }) {
  const [state, action] = useActionState(answerPortal, null);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {Object.entries(SUPPLIER_QUESTIONS).map(([key, q]) => (
        <Field key={key} label={q.label} hint={q.unit ? `In ${q.unit}. Leave empty if you do not know.` : undefined}>
          {q.kind === "bool" ? (
            <Select name={key} defaultValue="">
              <option value="">Prefer not to say</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          ) : (
            <Input name={key} type="number" min={0} max={q.kind === "percent" ? 100 : undefined} step="any" />
          )}
        </Field>
      ))}
      <FormMessage state={state} />
      <SubmitButton busy="Sending…">Send answers</SubmitButton>
    </form>
  );
}
