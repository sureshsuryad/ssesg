import Link from "next/link";

import type { SetupStatus } from "@/lib/schemas";

/** Lists the Settings still missing before every calculation can run. Hidden once everything is entered. */
export function SetupBanner({ status, isAdmin }: { status: SetupStatus; isAdmin: boolean }) {
  if (status.ready) return null;
  const missing = status.steps.filter((s) => !s.done);
  return (
    <section
      className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"
      aria-labelledby="setup-title"
    >
      <h2 id="setup-title" className="font-semibold">
        Setup not finished: some results cannot be calculated yet
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {missing.map((s) => (
          <li key={s.step}>
            <span className="font-medium">{s.step}:</span> {s.detail}
          </li>
        ))}
      </ul>
      <p className="mt-3">
        {isAdmin ? (
          <Link href="/settings" className="font-medium underline">
            Enter them in Settings
          </Link>
        ) : (
          <>
            Only the platform admin can enter these.{" "}
            <Link href="/settings" className="font-medium underline">
              See Settings
            </Link>
          </>
        )}
      </p>
    </section>
  );
}
