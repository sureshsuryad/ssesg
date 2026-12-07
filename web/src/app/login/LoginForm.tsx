"use client";

import { useActionState } from "react";

import { login } from "@/app/auth/actions";
import { Field, FormMessage, Input, SubmitButton } from "@/components/ui";

export function LoginForm({ next, email }: { next?: string; email?: string }) {
  const [state, action] = useActionState(login, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required defaultValue={email} />
      </Field>
      <Field label="Password">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <FormMessage state={state} />
      <SubmitButton busy="Signing in…" className="w-full">
        Sign in
      </SubmitButton>
    </form>
  );
}
