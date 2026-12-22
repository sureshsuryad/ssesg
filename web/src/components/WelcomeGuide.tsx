"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

export type GuideStep = { key: string; title: string; detail: string; href: string; done: boolean };

const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

/** First-time checklist on Home. Steps tick themselves from real records; "Hide" is remembered in this browser. */
export function WelcomeGuide({ companyId, steps }: { companyId: number; steps: GuideStep[] }) {
  const key = `esg-welcome-hidden-${companyId}`;
  const hidden = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(key) === "1",
    () => false,
  );
  const done = steps.filter((s) => s.done).length;
  if (hidden || done === steps.length) return null;
  const next = steps.find((s) => !s.done);
  return (
    <section aria-label="Getting started" className="mb-6 rounded-lg border border-emerald-300 bg-emerald-50 p-4" data-testid="welcome-guide">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold text-gray-900">Welcome! Your first report in {steps.length} steps</h2>
          <p className="text-sm text-gray-700">
            {done} of {steps.length} done. Each step ticks itself when you finish it.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            window.localStorage.setItem(key, "1");
            window.dispatchEvent(new StorageEvent("storage"));
          }}
          className="text-sm text-gray-600 hover:underline"
        >
          Hide this guide
        </button>
      </div>
      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li key={s.key} className="flex items-start gap-3 rounded-md bg-white p-3 text-sm" data-testid={`guide-${s.key}`}>
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                s.done ? "bg-emerald-700 text-white" : "border border-gray-300 text-gray-700"
              }`}
            >
              {s.done ? "✓" : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`font-medium ${s.done ? "text-gray-500 line-through" : "text-gray-900"}`}>
                {s.title}
                <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
              </p>
              {!s.done && <p className="text-gray-600">{s.detail}</p>}
            </div>
            {!s.done && s === next && (
              <Link href={s.href} className="shrink-0 rounded-md bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800">
                Start
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
