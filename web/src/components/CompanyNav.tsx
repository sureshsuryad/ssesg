"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

import { activeOf, visibleNav } from "@/lib/navigation";
import type { Role } from "@/lib/schemas";

/** Two rows: the jobs (Home, Collect, Review, Insights, Act, Report, Settings), then the pages of the open job. */
export function CompanyNav({ modules, role, simple = false }: { modules: string[]; role: Role | null; simple?: boolean }) {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  const base = `/companies/${id}`;
  const groups = visibleNav(modules, role, simple);
  const active = activeOf(pathname, base);
  const open = groups.find((g) => g.key === active.group);
  const pill = (on: boolean) =>
    `block border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${
      on ? "border-emerald-700 text-emerald-800" : "border-transparent text-gray-600 hover:text-gray-900"
    }`;
  return (
    <nav aria-label="Company sections" className="-mx-4 px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-1 overflow-x-auto border-b border-gray-200">
        {groups.map((g) => (
          <li key={g.key}>
            <Link
              href={base + g.items[0].href}
              aria-current={g.key === active.group ? "true" : undefined}
              className={pill(g.key === active.group)}
            >
              {g.label}
            </Link>
          </li>
        ))}
        {simple && (
          <li className="ml-auto">
            <Link
              href={`${base}/setup`}
              className="block px-3 py-2 text-sm whitespace-nowrap text-emerald-700 hover:underline"
              title="Simple mode is on. Switch it off in Company setup to see Insights and Act."
            >
              + More features
            </Link>
          </li>
        )}
      </ul>
      {open && open.key !== "home" && (
        <ul aria-label={`${open.label} pages`} className="mt-2 flex flex-wrap gap-2">
          {open.items.map((i) => {
            const on = i.href === active.item;
            return (
              <li key={i.href}>
                <Link
                  href={base + i.href}
                  aria-current={on ? "page" : undefined}
                  className={`block rounded-full px-3 py-1 text-sm ${
                    on ? "bg-emerald-700 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  {i.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
