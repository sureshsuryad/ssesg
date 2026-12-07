"use client";

import { useActionState } from "react";

import { register } from "@/app/auth/actions";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui";

export function SignupForm() {
  const [state, action] = useActionState(register, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="Your name">
        <Input name="name" autoComplete="name" required minLength={2} />
      </Field>
      <Field label="Work email">
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" hint="At least 8 characters.">
        <Input name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton busy="Creating account…" className="w-full">
        Create account
      </SubmitButton>
    </form>
  );
}
