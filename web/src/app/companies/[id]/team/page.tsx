import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader, SignInHint } from "@/components/CompanyHeader";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { ROLE_HELP, ROLE_LABELS } from "@/lib/format";

import { AddMemberForm, MemberRow } from "./TeamForms";

async function Content({ params }: Pick<PageProps<"/companies/[id]/team">, "params">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  if (!ctx.access.role) {
    return (
      <>
        <CompanyHeader ctx={ctx} title="Team" />
        <div className="mt-4">
          <SignInHint ctx={ctx} need="Only members can see who belongs to a company." />
        </div>
      </>
    );
  }
  const loaded = await fetchOr(() => Promise.all([api.members(ctx.id), api.me()]));
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [members, me] = loaded.data;
  {
    const isAdmin = can(ctx.access.role, "admin");
    return (
      <>
        <CompanyHeader ctx={ctx} title="Team" />
        <div className="mt-6 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <Card title={`${members.length} member${members.length === 1 ? "" : "s"}`}>
            {isAdmin ? (
              <ul className="-mx-5 -mb-5 divide-y divide-gray-100 border-t border-gray-100">
                {members.map((m) => (
                  <MemberRow key={m.user_id} member={m} companyId={ctx.id} isMe={m.user_id === me.id} />
                ))}
              </ul>
            ) : (
              <ul className="divide-y divide-gray-100 text-sm">
                {members.map((m) => (
                  <li key={m.user_id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>
                      {m.name} <span className="text-gray-500">{m.email}</span>
                    </span>
                    <span className="font-medium" title={ROLE_HELP[m.role]}>
                      {ROLE_LABELS[m.role]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {isAdmin ? (
            <Card title="Add a colleague">
              <AddMemberForm companyId={ctx.id} />
            </Card>
          ) : (
            <SignInHint ctx={ctx} need="Only admins can add people or change roles." />
          )}
        </div>
      </>
    );
  }
}

export default function TeamPage({ params }: PageProps<"/companies/[id]/team">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading team…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
