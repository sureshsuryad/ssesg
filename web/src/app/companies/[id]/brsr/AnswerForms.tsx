"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton, useSubmitKeepingValues } from "@/components/ui";
import type { BrsrQuestion, Member } from "@/lib/schemas";

import { answerAction, copyLastYear, saveAnswer } from "./actions";

type Common = { companyId: number; fy: string };

export function AnswerEditor({ companyId, fy, q, members }: Common & { q: BrsrQuestion; members: Member[] }) {
  const [state, action] = useActionState(saveAnswer, null);
  const save = useSubmitKeepingValues(action);
  return (
    <form onSubmit={save.onSubmit} className="mt-3 space-y-2" aria-label={`Answer for ${q.ref}`}>
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="fy" value={fy} />
      <input type="hidden" name="qid" value={q.id} />
      <textarea
        name="text"
        aria-label={`Answer: ${q.ref}`}
        defaultValue={q.answer?.text ?? ""}
        rows={4}
        maxLength={20000}
        className="w-full rounded-md border border-gray-300 p-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-2">
        {members.length > 0 && (
          <label className="text-xs text-gray-700">
            Owner{" "}
            <select
              name="owner"
              defaultValue={q.answer?.owner ?? ""}
              className="rounded border border-gray-300 px-1 py-1 text-xs"
            >
              <option value="">Not assigned</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.email}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <SubmitButton busy="Saving…">Save draft</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function AnswerAction({
  companyId,
  fy,
  qid,
  action,
  label,
}: Common & { qid: string; action: "submit" | "approve" | "reject"; label: string }) {
  const [state, run] = useActionState(answerAction, null);
  return (
    <form action={run} className="inline-block">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="fy" value={fy} />
      <input type="hidden" name="qid" value={qid} />
      <input type="hidden" name="action" value={action} />
      <button
        type="submit"
        className={`rounded px-2 py-1 text-xs font-medium ${
          action === "reject" ? "bg-red-50 text-red-800 hover:bg-red-100" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
        }`}
      >
        {label}
      </button>
      {state && <span className={`ml-2 text-xs ${state.ok ? "text-emerald-800" : "text-red-700"}`}>{state.message}</span>}
    </form>
  );
}

export function CopyLastYear({ companyId, fy }: Common) {
  const [state, run] = useActionState(copyLastYear, null);
  return (
    <form action={run} className="space-y-2">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="fy" value={fy} />
      <SubmitButton busy="Copying…">Copy last year&apos;s approved answers</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
