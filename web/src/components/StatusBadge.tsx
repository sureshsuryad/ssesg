import { STATUS_LABELS } from "@/lib/format";
import type { MetricValue } from "@/lib/schemas";

const STYLES: Record<MetricValue["status"], string> = {
  draft: "bg-gray-100 text-gray-700",
  submitted: "bg-amber-50 text-amber-900",
  approved: "bg-emerald-50 text-emerald-800",
  rejected: "bg-red-50 text-red-800",
};

export function StatusBadge({ status }: { status: MetricValue["status"] }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
