import type { EvidenceLevel } from "@/lib/schemas";

export const EVIDENCE_LABELS: Record<EvidenceLevel, string> = {
  verified: "Verified",
  evidenced: "Backed by a document",
  entered: "Typed, no document",
  estimated: "Estimate",
};

const STYLES: Record<EvidenceLevel, string> = {
  verified: "bg-emerald-50 text-emerald-800",
  evidenced: "bg-sky-50 text-sky-900",
  entered: "bg-gray-100 text-gray-700",
  estimated: "bg-amber-50 text-amber-900",
};

/** What backs a number. Always text, never colour alone. */
export function EvidenceBadge({ level }: { level: EvidenceLevel }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STYLES[level]}`}>
      {EVIDENCE_LABELS[level]}
    </span>
  );
}
