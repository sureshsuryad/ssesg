import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { Card } from "@/components/Card";
import { api } from "@/lib/api";
import { fetchOr } from "@/lib/companyContext";
import { defaultYear, selectableYears } from "@/lib/format";
import { fySchema, type Portfolio } from "@/lib/schemas";
import { getToken } from "@/lib/session";

import { AddClientForm, AddConsultantForm, CreateFirmForm, EngagementForm } from "./FirmForms";

const LEVEL = {
  red: { label: "At risk", cls: "bg-red-100 text-red-900", icon: "●" },
  amber: { label: "Watch", cls: "bg-amber-100 text-amber-900", icon: "▲" },
  green: { label: "On track", cls: "bg-emerald-100 text-emerald-900", icon: "✓" },
  done: { label: "Ready", cls: "bg-emerald-700 text-white", icon: "★" },
} as const;

const STEP_LABELS: Record<string, string> = { setup: "Setup", collect: "Collect", review: "Review", report: "Report" };

function Steps({ steps }: { steps: Portfolio["clients"][number]["steps"] }) {
  return (
    <ol className="flex gap-1" aria-label="Progress">
      {Object.entries(steps).map(([k, s]) => (
        <li
          key={k}
          title={`${STEP_LABELS[k] ?? k}${s.pct != null ? `: ${s.pct}%` : ""}${s.done ? " (done)" : ""}`}
          className={`rounded px-1.5 py-0.5 text-[11px] ${s.done ? "bg-emerald-700 text-white" : "bg-gray-100 text-gray-700"}`}
        >
          {STEP_LABELS[k] ?? k}
          {!s.done && s.pct != null ? ` ${Math.round(s.pct)}%` : ""}
        </li>
      ))}
    </ol>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/firm">, "searchParams">) {
  if (!(await getToken())) redirect("/login?next=/firm");
  const mine = await fetchOr(() => api.myFirm());
  if ("problem" in mine) return <ApiProblem message={mine.problem} />;
  const firm = mine.data;
  if (!firm.firm) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="text-2xl font-semibold text-gray-900">Run ESG reporting for your clients</h1>
        <p className="mt-2 text-gray-600">
          For ESG consultants. Add each client company once, invite the client&apos;s team to enter their data, and
          see every client on one board: who is behind, what is waiting for your approval and how close each
          deadline is. Your consultants work in all your clients without separate invitations.
        </p>
        <div className="mt-6 rounded-lg border border-gray-200 bg-white p-6">
          <CreateFirmForm />
        </div>
      </div>
    );
  }
  const requested = fySchema.safeParse((await searchParams).fy);
  const fy = requested.success ? requested.data : defaultYear([]);
  const board = await fetchOr(() => api.portfolio(firm.firm!.id, fy));
  if ("problem" in board) return <ApiProblem message={board.problem} />;
  const { summary, clients } = board.data;
  const partner = firm.role === "partner";
  const emailOf = new Map(firm.team.map((t) => [t.name, t.email]));
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{firm.firm.name}</h1>
          <p className="text-sm text-gray-600">
            Client board · you are a {firm.role} · {firm.team.length} people in the team
          </p>
        </div>
      </div>
      <nav aria-label="Financial year" className="mt-4 flex flex-wrap gap-2">
        {selectableYears([fy]).map((y) => (
          <Link
            key={y}
            href={`/firm?fy=${y}`}
            aria-current={y === fy ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${
              y === fy ? "border-emerald-700 bg-emerald-700 text-white" : "border-gray-300 bg-white text-gray-700"
            }`}
          >
            {y}
          </Link>
        ))}
      </nav>
      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="firm-summary">
        {[
          ["Clients", summary.clients],
          ["At risk", summary.red],
          ["Watch", summary.amber],
          ["Waiting for approval", summary.waiting_approval],
          ["Deadlines in 30 days", summary.due_30_days],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-gray-200 bg-white p-3">
            <dt className="text-xs text-gray-600">{k}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-gray-900">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-6">
        <h2 className="text-lg font-semibold text-gray-900">Clients, most urgent first</h2>
        {clients.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-gray-600">
            No clients yet. {partner ? "Add your first client below." : "Ask a partner to add clients."}
          </p>
        ) : (
          <ul className="mt-3 space-y-3" data-testid="firm-clients">
            {clients.map((c) => {
              const lv = LEVEL[c.health.level];
              return (
                <li key={c.company_id} className="rounded-lg border border-gray-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link href={`/companies/${c.company_id}?fy=${fy}`} className="font-semibold text-emerald-800 hover:underline">
                        {c.name}
                      </Link>
                      <p className="text-xs text-gray-600">
                        {c.service_label} · {c.sector}
                        {c.lead ? ` · lead ${c.lead}` : ""}
                        {c.deadline ? ` · due ${c.deadline}` : ""}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${lv.cls}`} data-testid={`health-${c.company_id}`}>
                      {lv.icon} {lv.label}: {c.health.reason}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-700">
                    <Steps steps={c.steps} />
                    <span>{c.required_missing} required missing</span>
                    <span>{c.waiting_approval} waiting for approval</span>
                    <span>{c.overdue_tasks} overdue tasks</span>
                    <span>Evidence {c.evidence_pct ?? 0}%</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-sm">
                    <Link href={`/companies/${c.company_id}/approvals?fy=${fy}`} className="text-emerald-700 hover:underline">
                      Review
                    </Link>
                    <Link href={`/companies/${c.company_id}/tasks?fy=${fy}`} className="text-emerald-700 hover:underline">
                      Data tasks
                    </Link>
                    <Link href={`/companies/${c.company_id}/brsr?fy=${fy}`} className="text-emerald-700 hover:underline">
                      BRSR
                    </Link>
                    <Link href={`/companies/${c.company_id}/team`} className="text-emerald-700 hover:underline">
                      Client team
                    </Link>
                  </div>
                  {partner && (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-gray-600">Change service, deadline or lead</summary>
                      <EngagementForm
                        firm={firm}
                        companyId={c.company_id}
                        name={c.name}
                        service={c.service}
                        deadline={c.deadline}
                        leadEmail={c.lead ? emailOf.get(c.lead) : undefined}
                      />
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {partner && (
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <Card title="Add a client">
            <AddClientForm firm={firm} />
          </Card>
          <Card title="Your team">
            <ul className="mb-4 divide-y divide-gray-100 text-sm" data-testid="firm-team">
              {firm.team.map((t) => (
                <li key={t.user_id} className="flex justify-between py-1.5">
                  <span>
                    {t.name} <span className="text-gray-500">· {t.email}</span>
                  </span>
                  <span className="capitalize text-gray-700">{t.role}</span>
                </li>
              ))}
            </ul>
            <AddConsultantForm firmId={firm.firm.id} />
          </Card>
        </div>
      )}
    </>
  );
}

export default function FirmPage({ searchParams }: PageProps<"/firm">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
