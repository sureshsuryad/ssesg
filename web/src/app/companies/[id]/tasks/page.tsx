import Link from "next/link";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { CompanyHeader } from "@/components/CompanyHeader";
import { YearTabs } from "@/components/YearTabs";
import { api } from "@/lib/api";
import { can, fetchOr, loadCompany } from "@/lib/companyContext";
import { defaultYear, selectableYears } from "@/lib/format";
import { fySchema, type Tasks } from "@/lib/schemas";

import { OwnerForm, RemoveOwner } from "./OwnerForms";

const STATE_LABEL = { sent_back: "Sent back", overdue: "Overdue", due_soon: "Due soon" } as const;
const STATE_STYLE = {
  sent_back: "bg-red-50 text-red-800",
  overdue: "bg-amber-50 text-amber-900",
  due_soon: "bg-gray-100 text-gray-700",
} as const;

function TaskList({ tasks, companyId, fy }: { tasks: Tasks["tasks"]; companyId: number; fy: string }) {
  if (tasks.length === 0) return <p className="text-sm text-gray-600">Nothing overdue or due in the next two weeks.</p>;
  return (
    <ul className="divide-y divide-gray-100" data-testid="task-list">
      {tasks.map((t) => {
        const href =
          t.state === "sent_back" || !t.month
            ? `/companies/${companyId}/data?fy=${encodeURIComponent(fy)}`
            : `/companies/${companyId}/monthly?fy=${encodeURIComponent(fy)}${t.site_id ? `&site=${t.site_id}` : ""}`;
        return (
          <li key={`${t.owner_id}-${t.period}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>
              <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-medium ${STATE_STYLE[t.state]}`}>
                {STATE_LABEL[t.state]}
              </span>
              <span className="font-medium text-gray-900">{t.label}</span>
              {t.site && <span className="text-gray-600"> · {t.site}</span>}
              <span className="text-gray-600"> · {t.period}</span>
              {t.due && <span className="text-gray-500"> · due {t.due}</span>}
            </span>
            <Link href={href} className="text-emerald-800 underline">
              Enter
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

async function Content({ params, searchParams }: Pick<PageProps<"/companies/[id]/tasks">, "params" | "searchParams">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const requested = fySchema.safeParse((await searchParams).fy);
  const isAdmin = can(ctx.access.role, "admin");
  const loaded = await fetchOr(async () => {
    const years = await api.years(ctx.id);
    const fy = requested.success ? requested.data : defaultYear(years);
    const [mine, everyone, owners, metrics, sites, members] = await Promise.all([
      api.tasks(ctx.id, fy, true),
      api.tasks(ctx.id, fy, false),
      api.owners(ctx.id),
      isAdmin ? api.metrics() : Promise.resolve([]),
      api.sites(ctx.id),
      isAdmin ? api.members(ctx.id) : Promise.resolve([]),
    ]);
    return { years, fy, mine, everyone, owners, metrics, sites, members };
  });
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const { years, fy, mine, everyone, owners, metrics, sites, members } = loaded.data;
  return (
    <>
      <CompanyHeader ctx={ctx} title="My tasks" />
      <div className="mt-4">
        <YearTabs companyId={ctx.id} years={selectableYears([...years, fy])} current={fy} path="/tasks" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title={`Yours · ${mine.counts.overdue} overdue, ${mine.counts.due_soon} due soon`}>
          <TaskList tasks={mine.tasks} companyId={ctx.id} fy={fy} />
          <p className="mt-3 text-xs text-gray-500">
            Reminders are shown here and on Home. E-mail reminders are not sent yet.
          </p>
        </Card>
        <Card title={`Whole team · ${everyone.tasks.length} open`}>
          {everyone.tasks.length === 0 ? (
            <p className="text-sm text-gray-600">No open tasks for the team.</p>
          ) : (
            <ul className="space-y-1 text-sm" data-testid="team-tasks">
              {Object.entries(
                everyone.tasks.reduce<Record<string, number>>((acc, t) => {
                  acc[t.email] = (acc[t.email] ?? 0) + 1;
                  return acc;
                }, {}),
              ).map(([email, n]) => (
                <li key={email}>
                  <span className="font-medium">{email}</span>: {n} open
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={`Data owners (${owners.length})`}>
          {owners.length === 0 ? (
            <p className="text-sm text-gray-600">
              No owners yet. Give each bill or register one owner so nothing is forgotten.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100 text-sm" data-testid="owner-list">
              {owners.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium text-gray-900">{o.label}</span>
                    {o.site && <span className="text-gray-600"> · {o.site}</span>}
                    <span className="text-gray-600">
                      {" "}
                      · {o.name || o.email} · {o.frequency === "monthly" ? "monthly" : "yearly"}, due {o.due_days} days
                      after
                    </span>
                  </span>
                  {isAdmin && <RemoveOwner companyId={ctx.id} ownerId={o.id} label={o.label} />}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {isAdmin && (
          <Card title="Assign a data owner">
            <OwnerForm companyId={ctx.id} metrics={metrics} sites={sites} members={members} />
          </Card>
        )}
      </div>
    </>
  );
}

export default function TasksPage({ params, searchParams }: PageProps<"/companies/[id]/tasks">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading tasks…</p>}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
