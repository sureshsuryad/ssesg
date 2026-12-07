"use client";

import { useActionState } from "react";

import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui";
import { ROLE_HELP, ROLE_LABELS } from "@/lib/format";
import { ROLES, type Member } from "@/lib/schemas";

import { addMember, changeRole, removeMember } from "./actions";

function RoleOptions() {
  return (
    <>
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {ROLE_LABELS[r]}
        </option>
      ))}
    </>
  );
}

export function MemberRow({ member, companyId, isMe }: { member: Member; companyId: number; isMe: boolean }) {
  const [roleState, roleAction] = useActionState(changeRole, null);
  const [removeState, removeAction] = useActionState(removeMember, null);
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium text-gray-900">
            {member.name} {isMe && <span className="text-xs text-gray-500">(you)</span>}
          </p>
          <p className="text-sm text-gray-600">{member.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form action={roleAction} className="flex items-center gap-2">
            <input type="hidden" name="companyId" value={companyId} />
            <input type="hidden" name="userId" value={member.user_id} />
            <label className="sr-only" htmlFor={`role-${member.user_id}`}>
              Role for {member.email}
            </label>
            <Select id={`role-${member.user_id}`} name="role" defaultValue={member.role} className="mt-0 w-36">
              <RoleOptions />
            </Select>
            <SubmitButton variant="secondary" busy="Saving…">
              Save
            </SubmitButton>
          </form>
          <form action={removeAction}>
            <input type="hidden" name="companyId" value={companyId} />
            <input type="hidden" name="userId" value={member.user_id} />
            <SubmitButton variant="danger" busy="Removing…">
              Remove
            </SubmitButton>
          </form>
        </div>
      </div>
      <div className="mt-2 space-y-2">
        <FormMessage state={roleState} />
        <FormMessage state={removeState} />
      </div>
    </li>
  );
}

export function AddMemberForm({ companyId }: { companyId: number }) {
  const [state, action] = useActionState(addMember, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email">
          <Input name="email" type="email" required />
        </Field>
        <Field label="Role">
          <Select name="role" defaultValue="data_entry">
            <RoleOptions />
          </Select>
        </Field>
      </div>
      <fieldset className="rounded-md border border-gray-200 p-4">
        <legend className="px-1 text-sm font-medium text-gray-800">Only if they have no account yet</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Their name">
            <Input name="name" maxLength={200} />
          </Field>
          <Field label="First password" hint="At least 8 characters. Share it with them privately.">
            <Input name="password" type="text" autoComplete="off" minLength={8} />
          </Field>
        </div>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton busy="Adding…">Add to company</SubmitButton>
      <ul className="space-y-1 text-xs text-gray-600">
        {ROLES.map((r) => (
          <li key={r}>
            <span className="font-medium">{ROLE_LABELS[r]}:</span> {ROLE_HELP[r]}
          </li>
        ))}
      </ul>
    </form>
  );
}
