import Link from "next/link";

import { api } from "@/lib/api";
import { formatPct } from "@/lib/format";
import { NEXT_STEP_HREF } from "@/lib/navigation";
import { HOME_STEPS } from "@/lib/schemas";

import { WelcomeGuide } from "./WelcomeGuide";

const STEP_LABELS = { setup: "Set up", collect: "Collect", review: "Review", report: "Report" } as const;
const WAITING_HREF: Record<string, string> = { approvals: "/approvals", data: "/data", checks: "/data", tasks: "/tasks" };

/** Home: where this year's reporting stands and the ONE thing this person should do next. */
export async function HomePanel({ companyId, fy }: { companyId: number; fy: string }) {
  const home = await api.home(companyId, fy).catch(() => null);
  if (!home) return null;
  const base = `/companies/${companyId}`;
  const href = (key: string) => {
    const path = NEXT_STEP_HREF[key] ?? "";
    return path.startsWith("#") ? path : `${base}${path}?fy=${encodeURIComponent(fy)}`;
  };
  const st = home.start;
  const fyq = `?fy=${encodeURIComponent(fy)}`;
  const canSetUp = home.role === "admin";
  const guide = st && home.role !== "auditor" && home.role !== "viewer"
    ? [
        ...(canSetUp
          ? [
              { key: "setup", title: "Tell us how you report", detail: "Reporting year, base year and boundary. 2 minutes.",
                href: `${base}/setup`, done: st.profile_done },
              { key: "sites", title: "Add your sites", detail: "Your plants, offices and warehouses.",
                href: `${base}/sites`, done: st.sites > 0 },
            ]
          : []),
        { key: "data", title: "Enter your first numbers", detail: "Type a month's electricity and diesel, or upload a bill and let the app read it.",
          href: `${base}/monthly${fyq}`, done: st.values > 0 },
        { key: "send", title: "Send them for approval", detail: "On Data entry, tick your values and press Send for approval.",
          href: `${base}/data${fyq}`, done: st.sent > 0 },
        ...(canSetUp
          ? [{ key: "team", title: "Invite a colleague to approve", detail: "A second person checks every number. Add them on Team.",
               href: `${base}/team`, done: st.members > 1 }]
          : []),
      ]
    : [];
  return (
    <section aria-label="Next step" className="mb-6 space-y-4" data-testid="home-panel">
      {guide.length > 0 && <WelcomeGuide companyId={companyId} steps={guide} />}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={`Reporting progress for ${fy}`}>
        {HOME_STEPS.map((k, i) => {
          const s = home.steps[k];
          return (
            <li
              key={k}
              className={`rounded-lg border p-3 text-sm ${
                s.done ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-white"
              }`}
              data-testid={`step-${k}`}
            >
              <p className="font-medium text-gray-900">
                <span aria-hidden="true">{s.done ? "✓" : `${i + 1}.`}</span> {STEP_LABELS[k]}
                {s.pct != null && <span className="ml-1 font-normal text-gray-600">{formatPct(s.pct)}</span>}
                <span className="sr-only">{s.done ? " (done)" : " (not done)"}</span>
              </p>
              <p className="mt-1 text-xs text-gray-600">{s.detail}</p>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-col gap-3 rounded-lg border border-emerald-300 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wide text-emerald-800 uppercase">Your next step · {fy}</p>
          <p className="mt-1 font-semibold text-gray-900" data-testid="next-step">
            {home.next.title}
          </p>
          <p className="mt-1 text-sm text-gray-600">{home.next.detail}</p>
        </div>
        <Link
          href={href(home.next.key)}
          className="shrink-0 rounded-md bg-emerald-700 px-4 py-2 text-center text-sm font-medium text-white hover:bg-emerald-800"
        >
          {home.next.action}
        </Link>
      </div>
      {home.waiting.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm" aria-label="Waiting">
          {home.waiting.map((w) => (
            <li key={w.key}>
              <Link
                href={`${base}${WAITING_HREF[w.key] ?? ""}?fy=${encodeURIComponent(fy)}`}
                className="block rounded-full bg-amber-50 px-3 py-1 text-amber-900 hover:bg-amber-100"
              >
                <span className="font-semibold">{w.count}</span> {w.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
