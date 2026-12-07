import { Suspense } from "react";

import { ApiProblem } from "@/components/ApiProblem";
import { CompanyHeader } from "@/components/CompanyHeader";
import { api } from "@/lib/api";
import { fetchOr, loadCompany } from "@/lib/companyContext";
import type { AuditEntry } from "@/lib/schemas";

function describe(e: AuditEntry): string {
  const after = e.after ?? {};
  const before = e.before ?? {};
  const pick = (o: Record<string, unknown>, k: string) => (o[k] === undefined ? undefined : String(o[k]));
  switch (e.entity) {
    case "metric_value": {
      const metric = pick(after, "metric");
      if (metric) {
        const was = pick(before, "value");
        return `${metric} ${pick(after, "fy") ?? ""}: ${was !== undefined ? `${was} → ` : ""}${pick(after, "value")}`;
      }
      const count = pick(after, "count");
      const status = pick(after, "status");
      const comment = pick(after, "comment");
      return [count ? `${count} values` : `value #${e.entity_id}`, status && `now ${status}`, comment && `"${comment}"`]
        .filter(Boolean)
        .join(" · ");
    }
    case "membership":
      return [pick(after, "email"), pick(before, "role") && `${pick(before, "role")} →`, pick(after, "role")]
        .filter(Boolean)
        .join(" ");
    default: {
      const name = pick(after, "name") ?? pick(after, "filename") ?? pick(after, "note");
      return name ?? `${e.entity} #${e.entity_id}`;
    }
  }
}

async function Content({ params }: Pick<PageProps<"/companies/[id]/audit">, "params">) {
  const ctx = await loadCompany(params);
  if ("problem" in ctx) return <ApiProblem message={ctx.problem} />;
  const loaded = await fetchOr(() => Promise.all([api.audit(ctx.id), api.verifyAudit()]));
  if ("problem" in loaded) return <ApiProblem message={loaded.problem} />;
  const [entries, chain] = loaded.data;
  {
    return (
      <>
        <CompanyHeader ctx={ctx} title="Audit trail" />
        <p
          className={`mt-4 rounded-md p-3 text-sm ${chain.valid ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}
          data-testid="audit-verify"
        >
          {chain.valid
            ? `✓ Chain intact: all ${chain.entries_checked.toLocaleString("en-IN")} entries checked. Every entry holds the fingerprint (hash) of the one before, so editing history would break the chain.`
            : `✗ The chain is broken at entry ${chain.broken_at_id}: someone changed the log directly in the database.`}
        </p>
        <div className="mt-6 overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600 uppercase">
              <tr>
                <th className="p-3">When (UTC)</th>
                <th className="p-3">Who</th>
                <th className="p-3">Action</th>
                <th className="p-3">Details</th>
                <th className="p-3">Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="p-3 whitespace-nowrap tabular-nums">{e.at.slice(0, 19).replace("T", " ")}</td>
                  <td className="p-3">{e.actor}</td>
                  <td className="p-3 capitalize">{e.action.replaceAll("_", " ")}</td>
                  <td className="p-3">{describe(e)}</td>
                  <td className="p-3 font-mono text-xs text-gray-500">{e.hash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-gray-500">Latest 200 entries for this company, newest first.</p>
      </>
    );
  }
}

export default function AuditPage({ params }: PageProps<"/companies/[id]/audit">) {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading audit trail…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
